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
  { preset: 'pro-wood-knock', subject: 'onion', subjects: ['onion', 'onions', 'vegetable', 'vegetables', 'wood', 'board', 'garlic', 'ginger', 'chilli', 'chillies', 'herb', 'herbs'], pattern: /\b(chopped|chops|chopping|sliced|slices|slicing|diced|dices)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(onions?|vegetables?|carrots?|potatoes?|wood|firewood|garlic|ginger|chillies?|herbs?)\b/i },
  { preset: 'pro-steel-strike', subject: 'nail', subjects: ['nail', 'nails', 'hammer'], pattern: /\b(hammered|hammers|hammering|nailed|nails|nailing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(nails?|peg|stake)\b/i },
  { preset: 'pro-typewriter-clack', subject: 'letter', subjects: ['letter', 'letters', 'message', 'messages', 'keyboard', 'typewriter'], pattern: /\b(typed|types|typing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(letter|message|email|report|story|page|keys?)\b/i },
  // More human actions narration actually uses (probe 2026-12-24:
  // poured tea / counted coins were silent). Object list is the
  // guard: "poured her heart out" and "counted the days" stay
  // silent because heart/days are not liquid/coin.
  { preset: 'pro-water-flow', subject: 'tea', subjects: ['tea', 'water', 'milk', 'coffee', 'oil', 'kettle', 'cup', 'cups', 'bucket', 'pitcher', 'jug', 'bottle', 'well', 'tap'], pattern: /\b(poured|pours|pouring)\s+(?:the\s+|a\s+|her\s+|his\s+|out\s+the\s+)?(?:\w+\s+)?(?:tea|water|milk|coffee|oil)\b|\b(filled|fills|filling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bucket|pitcher|jug|bottle|pot)\b[^.]*\b(?:well|tap|water|filter|jug|pitcher)\b|\b(emptied|empties|emptying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bucket|pitcher|jug|bottle|pot|basin)\b[^.]*\b(?:drain|sink|river|pond|water)\b/i },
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
  { preset: 'pro-coin-drop', subject: 'coin', subjects: ['coin', 'coins'], pattern: /\bcoins?\s+(?:\w+ly\s+)?(falls|fell|drops|dropped|clatters|clattered|clinked|jingled|rattled|rattles|rattling|poured|pours)\b/i },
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
  { preset: 'pro-gristmill', subject: 'spices', subjects: ['spice', 'spices', 'turmeric', 'pepper', 'rice', 'grain', 'mortar', 'stone'], pattern: /\b(ground|grinds|grinding)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:spices?|turmeric|pepper|rice|grain|wheat|dal|lentils?)\b/i },
  { preset: 'pro-wood-knock', subject: 'mortar', subjects: ['mortar', 'spice', 'spices', 'garlic', 'coconut', 'coconuts', 'log', 'logs', 'firewood'], pattern: /\b(pounded|pounds|pounding|crushed|crushes|crushing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:spices?|garlic|ginger)\b[^.]*\bmortar\b|\b(cracked|cracks|cracking|split|splits|splitting)\s+(?:open\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?(?:coconuts?|logs?|firewood)\b/i },
  { preset: 'pro-steel-strike', subject: 'roof', subjects: ['roof', 'tin', 'sheet', 'sheets'], pattern: /\b(hammered|hammers|hammering|banged|bangs|banging)\s+(?:the\s+|a\s+)?(?:\w+\s+){0,2}?(?:tin\s+roof|roof|tin\s+sheets?|iron\s+sheets?)\b/i },
  { preset: 'pro-drum-beat', subject: 'drum', subjects: ['drum', 'drums'], pattern: /\b(struck|strikes|striking|hit|hits|hitting|beat|beats|beating|thumped|thumps|thumping|played|plays|playing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?drums?\b/i },
  { preset: 'pro-water-flow', subject: 'clothes', subjects: ['clothes', 'cloth', 'sari', 'shirt', 'shirts'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing|wrung|wrings|wringing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:clothes|cloth|sari|shirts?|sheets?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'dishes', subjects: ['dishes', 'dish', 'plate', 'plates', 'bowl', 'bowls', 'cup', 'cups'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing|stacked|stacks|stacking)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:dishes|plates?|bowls?|cups?)\b/i },
  { preset: 'pro-sand-drop', subject: 'grain', subjects: ['grain', 'seed', 'seeds', 'rice', 'salt', 'sugar'], pattern: /\b(scattered|scatters|scattering|sprinkled|sprinkles|sprinkling)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:grain|seeds?|rice|salt|sugar)\b/i },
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
  // Everyday work/water/market tellings stayed silent (probe
  // 2026-12-24: hammered the iron on the anvil, wove cloth on
  // the loom, the shop shutter rattled up, hailstones rattled
  // on the tin roof, the stream gurgled, the waterfall roared,
  // watered the plants, drew water from the well, cast the
  // fishing net, the boat bumped the jetty, weighed rice on
  // the scales, tapped her card on the machine, wrote on the
  // blackboard, stirred the curry — all silent, while credible
  // own-made presets existed; pro-ui-confirm no rule ever
  // called). Object/subject lists are the guards: hammering a
  // point, weaving a story, a hail of bullets, a stream of
  // visitors, watering down a story, casting a wide net,
  // weighing her words, tapping into savings, stirring trouble
  // and a camera shutter earn none of these (scoped guards in
  // figurativeSubject where the scan could still reach them).
  { preset: 'pro-blacksmith', subject: 'iron', subjects: ['iron', 'anvil', 'blacksmith'], pattern: /\b(hammered|hammers|hammering|struck|strikes|striking|beat|beats|beating)\s+(?:the\s+|a\s+)?(?:\w+\s+){0,2}?(?:iron|steel)(?!\s+(?:sheets?|roof|gate|door|rail))\b|\b(hammered|hammers|hammering)\b[^.]*\banvil\b/i },
  { preset: 'pro-power-loom', subject: 'loom', subjects: ['loom', 'looms'], pattern: /\b(wove|weaves|weaving|worked|works|working)\b[^.]*\blooms?\b|\blooms?\s+(?:\w+ly\s+)?(wove|weaves|weaving|clacked|clacks)\b/i },
  { preset: 'pro-garage-door', subject: 'shutter', subjects: ['shutter', 'shutters'], pattern: /\b(?:shop\s+|rolling\s+|metal\s+)?shutters?\s+(?:\w+ly\s+)?(rattled|rattles|rattling|clattered|clatters|clattering|rumbled|rumbles|rumbling|rolled|rolls|rolling|groaned|groans)\b|\b(pulled|pulls|pulling|raised|raises|raising|lifted|lifts|lifting|lowered|lowers|lowering|rolled|rolls|rolling)\s+(?:up\s+|down\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?shutters?(?:\s+(?:up|down))?\b/i },
  { preset: 'pro-rain-patter', subject: 'hail', subjects: ['hail', 'hailstones'], pattern: /\b(?:hail|hailstones?)\s+(?:\w+ly\s+)?(rattled|rattles|rattling|hammered|hammers|hammering|drummed|drums|drumming|pelted|pelts|pelting|beat|beats|beating|fell|falls|falling)\b/i },
  { preset: 'pro-water-flow', subject: 'stream', subjects: ['stream', 'streams', 'waterfall', 'waterfalls', 'brook'], pattern: /\b(?:streams?|brook)\s+(?:\w+ly\s+)?(gurgled|gurgles|gurgling|babbled|babbles|babbling|murmured|murmurs|murmuring|flowed|flows|flowing|rushed|rushes|rushing)\b|\bwaterfalls?\s+(?:\w+ly\s+)?(roared|roars|roaring|thundered|thunders|thundering|crashed|crashes|crashing|poured|pours|pouring|flowed|flows|flowing)\b/i },
  { preset: 'pro-water-flow', subject: 'plants', subjects: ['plant', 'plants', 'garden', 'seedlings', 'crops'], pattern: /\b(watered|waters|watering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:plants?|garden|seedlings?|crops?|vegetables?|flowers?|trees?)\b/i },
  { preset: 'pro-water-flow', subject: 'water', subjects: ['water', 'bucket', 'buckets'], pattern: /\b(drew|draws|drawing|hauled|hauls|hauling|lifted|lifts|lifting)\b[^.]*\bwater\b[^.]*\bwell\b|\b(drew|draws|drawing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?water\b/i },
  { preset: 'pro-water-splash', subject: 'net', subjects: ['net', 'nets'], pattern: /\b(cast|casts|casting|threw|throws|throwing|hauled|hauls|hauling|pulled|pulls|pulling|drew|draws|drawing)\s+(?:out\s+|in\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fishing\s+)?nets?\b[^.]*\b(?:water|river|sea|pond|lake|boat|fish|shore)\b|\b(cast|casts|casting|threw|throws|throwing|hauled|hauls|hauling|pulled|pulls|pulling)\s+(?:out\s+|in\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?fishing\s+nets?\b/i },
  { preset: 'pro-wood-knock', subject: 'boat', subjects: ['boat', 'boats', 'ferry', 'jetty', 'dock'], pattern: /\b(?:boats?|ferry)\s+(?:\w+ly\s+)?(bumped|bumps|bumping|thudded|thuds|thudding|knocked|knocks|knocking|scraped|scrapes|scraping)\b[^.]*\b(?:jetty|dock|pier|shore|bank|rocks?)\b/i },
  { preset: 'pro-balance-shift', subject: 'scales', subjects: ['scale', 'scales', 'balance'], pattern: /\b(weighed|weighs|weighing)\b[^.]*\b(?:scales?|balance)\b/i },
  { preset: 'pro-ui-confirm', subject: 'card', subjects: ['card', 'cards', 'reader', 'terminal', 'gate', 'turnstile', 'barrier', 'station', 'platform'], pattern: /\b(tapped|taps|tapping|swiped|swipes|swiping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?cards?\b[^.]*\b(?:machine|reader|terminal|till|checkout|counter|gate|turnstile|barrier|station|platform)\b|\b(tapped|taps|tapping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?cards?\s+to\s+pay\b/i },
  { preset: 'pro-marker-swipe', subject: 'blackboard', subjects: ['blackboard', 'chalkboard', 'chalk'], pattern: /\b(wrote|writes|writing|scribbled|scribbles|scribbling|drew|draws|drawing|erased|erases|erasing|wiped|wipes|wiping)\b[^.]*\b(?:blackboard|chalkboard)\b|\bchalk\s+(?:\w+ly\s+)?(scratched|scratches|scratching|squeaked|squeaks|squeaking|tapped|taps|tapping)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'pot', subjects: ['pot', 'pots', 'pan', 'pans', 'spoon'], pattern: /\b(stirred|stirs|stirring|scrubbed|scrubs|scrubbing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:curry|soup|dal|rice|tea|coffee|pots?|pans?|cups?|mugs?)\b/i },
  // Everyday home/kitchen/river tellings stayed silent (probe
  // 2026-12-24: the broom scraped the yard, scrubbed the
  // floor, sliced the mango, the mixer grinder roared,
  // pedalled the sewing machine, steam hissed from the iron,
  // rinsed the rice, drained the pot, strained the tea,
  // churned the curd, mustard seeds crackled in the oil,
  // whisked the eggs, lit the incense, waves lapped the hull,
  // raked and burned the dry leaves, a mango fell with a
  // thud, stacked the firewood, bailed and poled the boat,
  // hauled up the anchor — all silent, while credible
  // own-made presets existed). Object/subject lists are the
  // guards: slicing a price, straining her voice, draining
  // his savings, tempering her anger, whisking her away,
  // lighting up her face, a wave of relief, stacking the
  // deck and hauling up prices earn none of these.
  { preset: 'pro-broom-sweep', subject: 'broom', subjects: ['broom', 'brooms'], pattern: /\bbrooms?\s+(?:\w+ly\s+)?(scraped|scrapes|scraping|swished|swishes|swishing)\b/i },
  { preset: 'pro-mop-slosh', subject: 'floor', subjects: ['floor', 'floors', 'tiles', 'steps', 'courtyard'], pattern: /\b(scrubbed|scrubs|scrubbing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:floors?|tiles|steps|courtyard)\b/i },
  { preset: 'pro-wood-knock', subject: 'knife', subjects: ['mango', 'mangoes', 'onion', 'onions', 'bread', 'vegetables', 'potato', 'potatoes', 'tomato', 'tomatoes', 'cucumber', 'lemon', 'lemons', 'fish', 'meat', 'cake', 'cheese'], pattern: /\b(sliced|slices|slicing|diced|dices|dicing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:mangos?|mangoes|onions?|bread|vegetables?|potatoes?|tomatoes?|cucumbers?|lemons?|fish|meat|cake|cheese)\b/i },
  { preset: 'pro-stand-mixer', subject: 'mixer', subjects: ['mixer', 'mixers', 'grinder', 'grinders', 'blender', 'blenders', 'juicer', 'juicers'], pattern: /\b(?:mixer\s+grinder|mixers?|grinders?|blenders?|juicers?)\s+(?:\w+ly\s+)?(roared|roars|roaring|whirred|whirs|whirring|hummed|hums|humming|ground|grinds|grinding)\b/i },
  { preset: 'pro-sewing-machine', subject: 'sewing', subjects: ['sewing', 'machine'], pattern: /\b(pedalled|pedals|pedalling|pedaled|pedaling|worked|works|working)\s+(?:the\s+|a\s+|her\s+|his\s+)?sewing\s+machine\b/i },
  { preset: 'pro-steam-iron', subject: 'steam', subjects: ['steam', 'iron', 'irons'], pattern: /\bsteam\s+(?:\w+ly\s+)?(hissed|hisses|hissing|rose|rises|rising|curled|curls|curling)\b[^.]*\birons?\b/i },
  { preset: 'pro-water-flow', subject: 'rice', subjects: ['rice', 'dal', 'lentils', 'water', 'tea', 'pot', 'pots'], pattern: /\b(rinsed|rinses|rinsing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:rice|dal|lentils?|vegetables?)\b|\b(drained|drains|draining)\s+(?:the\s+|a\s+)?(?:\w+\s+)?water\b|\b(strained|strains|straining)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:tea|rice|dal|water)\b/i },
  { preset: 'pro-butter-churn', subject: 'curd', subjects: ['curd', 'yogurt', 'yoghurt', 'churn', 'churns'], pattern: /\b(churned|churns|churning)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:curd|yoghurt|yogurt)\b/i },
  { preset: 'pro-oil-sizzle', subject: 'seeds', subjects: ['seed', 'seeds', 'mustard', 'cumin', 'dal', 'oil'], pattern: /\b(?:mustard\s+|cumin\s+)?seeds?\s+(?:\w+ly\s+)?(crackled|crackles|crackling|popped|pops|popping|sizzled|sizzles|sizzling)\b[^.]*\b(?:oil|pan|ghee)\b|\b(tempered|tempers|tempering)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:dal|curry|sambar)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'eggs', subjects: ['egg', 'eggs', 'batter', 'bowl', 'bowls'], pattern: /\b(whisked|whisks|whisking|beaten|beat|beats|beating)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:eggs?|batter)\b/i },
  { preset: 'pro-match-strike', subject: 'incense', subjects: ['incense', 'stick', 'sticks'], pattern: /\b(lit|lights|lighting|lighted)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+){0,2}?incense(?:\s+sticks?)?\b/i },
  { preset: 'pro-water-flow', subject: 'waves', subjects: ['wave', 'waves', 'hull', 'boat', 'boats', 'shore', 'jetty'], pattern: /\bwaves?\s+(?:\w+ly\s+)?(lapped|laps|lapping)\b[^.]*\b(?:hull|boats?|shore|jetty|pier|bank|rocks?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'leaves', subjects: ['leaf', 'leaves', 'rake'], pattern: /\b(raked|rakes|raking|gathered|gathers|gathering|swept|sweeps|sweeping)\s+(?:up\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?(?:dry\s+)?leaves\b/i },
  { preset: 'pro-fire-crackle', subject: 'leaves', subjects: ['leaf', 'leaves', 'firewood', 'wood', 'branches'], pattern: /\b(burned|burns|burning|burnt|lit|lights|lighting)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:dry\s+)?(?:leaves|firewood|branches|twigs)\b/i },
  { preset: 'pro-wood-knock', subject: 'mango', subjects: ['mango', 'mangoes', 'coconut', 'coconuts', 'fruit', 'jackfruit'], pattern: /\b(?:mangos?|mangoes|coconuts?|jackfruits?|fruit)\s+(?:\w+ly\s+)?(fell|falls|falling|dropped|drops|dropping|thudded|thuds|thudding)\b[^.]*\b(?:thud|ground|earth|roof|yard)\b|\b(?:mangos?|mangoes|coconuts?|jackfruits?)\s+(?:\w+ly\s+)?(thudded|thuds|thudding)\b/i },
  { preset: 'pro-wood-knock', subject: 'firewood', subjects: ['firewood', 'log', 'logs', 'wood'], pattern: /\b(stacked|stacks|stacking|piled|piles|piling)\s+(?:up\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?(?:firewood|logs?|wood)\b/i },
  { preset: 'pro-water-splash', subject: 'boat', subjects: ['boat', 'boats', 'water', 'oar', 'oars'], pattern: /\b(bailed|bails|bailing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?water\b[^.]*\bboats?\b|\b(poled|poles|poling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?boats?\b/i },
  { preset: 'pro-metal-clatter', subject: 'anchor', subjects: ['anchor', 'anchors', 'chain', 'chains'], pattern: /\b(hauled|hauls|hauling|raised|raises|raising|lifted|lifts|lifting|dropped|drops|dropping)\s+(?:up\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?anchors?\b|\banchors?\s+(?:\w+ly\s+)?(clanked|clanks|clanking|rattled|rattles|rattling)\b/i },
  // Everyday lock/road/work/money tellings stayed silent
  // (probe 2026-12-24: bolted the door, the latch clicked,
  // snapped the padlock, locked the gate with a padlock, the
  // auto rickshaw sputtered, nailed the board to the post,
  // counted the banknotes, coins rattled in the tin box —
  // all silent, while credible own-made presets existed).
  // Object/subject lists are the guards: bolting out of the
  // room, bolting his food, locking eyes, latching onto an
  // idea, a cycle rickshaw, nailing the interview and
  // counting the notes of a song earn none of these. Hand
  // threshing/milking/sawing and a plain harvester stay
  // silent by the earlier modifier-ownership design, and
  // pro-conche is a chocolate machine, not a conch shell.
  { preset: 'pro-keys-jingle', subject: 'lock', subjects: ['lock', 'locks', 'padlock', 'padlocks', 'latch', 'bolt', 'door', 'doors', 'gate', 'gates', 'shop'], pattern: /\b(bolted|bolts|bolting|latched|latches|latching|locked|locks|locking|unlocked|unlocks|unlocking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:doors?|gates?|shop|house|room)\b|\b(?:latch|padlocks?|bolt)\s+(?:\w+ly\s+)?(clicked|clicks|clicking|snapped|snaps|snapping|clanked|clanks|slid|slides)\b|\b(snapped|snaps|snapping|clicked|clicks|clicking|closed|closes|closing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?padlocks?\b/i },
  { preset: 'pro-motor-start', subject: 'rickshaw', subjects: ['rickshaw', 'rickshaws'], pattern: /\bauto[\s-]?rickshaws?\s+(?:\w+ly\s+)?(sputtered|sputters|sputtering|roared|roars|started|starts|revved|revs|coughed|pulled away)\b/i },
  { preset: 'pro-steel-strike', subject: 'board', subjects: ['board', 'boards', 'plank', 'planks', 'post', 'posts', 'panel', 'panels'], pattern: /\b(nailed|nails|nailing|hammered|hammers|hammering)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:boards?|planks?|posts?|panels?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'notes', subjects: ['note', 'notes', 'banknote', 'banknotes', 'money', 'cash'], pattern: /\b(counted|counts|counting|flicked|flicks|flicking)\s+(?:through\s+)?(?:the\s+|her\s+|his\s+|out\s+the\s+)?(?:\w+\s+)?(?:banknotes?|currency\s+notes?|rupee\s+notes?|taka\s+notes?)\b|\b(counted|counts|counting)\s+(?:the\s+|her\s+|his\s+)?notes\b[^.]*\b(?:counter|till|cash|shop|bank|drawer)\b/i },
  // Everyday road/desk/kitchen/river tellings stayed silent
  // (probe 2026-12-24: the bus braked, typed on the keyboard,
  // counted the change, opened the cash drawer, paddled the
  // canoe, swept the dust, the knife chopped, clothes flapped,
  // climbed the ladder, plucked the mangoes, beat the tabla,
  // cracked the egg, opened the umbrella — all silent, while
  // credible own-made presets existed). Object/subject lists
  // are the guards: the economy braking, typing a lie into
  // shape, counting the change in the weather, paddling in
  // shallow water of an argument, sweeping a gaze, clothes
  // flapping in a metaphor, climbing prices, plucking up
  // courage, cracking a joke and opening an umbrella of
  // protection earn none of these. Hens, donkey, elephant,
  // crow, conch, flute, harmonium, singing, whistling,
  // fireworks and a kicked ball stay honest silence — no
  // credible preset exists for them yet.
  { preset: 'pro-brake-squeal', subject: 'bus', subjects: ['bus', 'buses', 'car', 'cars', 'truck', 'trucks', 'train', 'trains', 'tram', 'rickshaw'], pattern: /\b(?:bus|car|truck|train|tram|auto[\s-]?rickshaw)\s+(?:\w+ly\s+)?(braked|brakes|braking)\b/i },
  { preset: 'pro-typewriter-clack', subject: 'keyboard', subjects: ['keyboard', 'keyboards', 'typewriter', 'typewriters'], pattern: /\b(typed|types|typing|tapped|taps|tapping)\b[^.]*\b(?:keyboard|typewriter)\b|\b(?:keyboard|typewriter)\s+(?:\w+ly\s+)?(clacked|clacks|clicked|clicks|rattled|rattles)\b/i },
  { preset: 'pro-coin-drop', subject: 'change', subjects: ['change', 'coins', 'coin'], pattern: /\b(counted|counts|counting)\s+(?:out\s+)?(?:the\s+|her\s+|his\s+)?change\b[^.]*\b(?:counter|till|shop|customer|drawer|cash)\b/i },
  { preset: 'pro-cash-register', subject: 'drawer', subjects: ['drawer', 'drawers', 'till', 'tills', 'register'], pattern: /\b(opened|opens|opening|pulled|pulls)\s+(?:the\s+|a\s+)?cash\s+drawer\b|\bcash\s+drawer\s+(?:\w+ly\s+)?(opened|opens|rang|rings|dinged|dings)\b/i },
  { preset: 'pro-water-splash', subject: 'canoe', subjects: ['canoe', 'canoes', 'boat', 'boats', 'kayak', 'kayaks', 'paddle', 'paddles'], pattern: /\b(paddled|paddles|paddling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:canoes?|boats?|kayaks?)\b/i },
  { preset: 'pro-broom-sweep', subject: 'dust', subjects: ['dust', 'dirt', 'floor', 'floors', 'courtyard', 'yard', 'broom', 'brooms'], pattern: /\b(swept|sweeps|sweeping)\s+(?:up\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?(?:dust|dirt)\b/i },
  { preset: 'pro-wood-knock', subject: 'knife', subjects: ['knife', 'knives', 'cabbage', 'board'], pattern: /\b(?:knife|knives)\s+(?:\w+ly\s+)?(chopped|chops|chopping|sliced|slices|slicing|thudded|thuds)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'clothes', subjects: ['clothes', 'sari', 'saris', 'shirt', 'shirts', 'sail', 'sails', 'curtain', 'curtains', 'flag', 'flags'], pattern: /\b(?:clothes|saris?|shirts?|sails?|curtains?|flags?|washing|laundry)\s+(?:\w+ly\s+)?(flapped|flaps|flapping|fluttered|flutters|fluttering|snapped|snaps)\b/i },
  { preset: 'pro-wood-creak', subject: 'ladder', subjects: ['ladder', 'ladders', 'stairs', 'staircase', 'steps'], pattern: /\b(climbed|climbs|climbing)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:ladders?|stairs|staircase|steps)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'mango', subjects: ['mango', 'mangoes', 'fruit', 'flower', 'flowers', 'leaves'], pattern: /\b(plucked|plucks|plucking|picked|picks|picking)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:mangos?|mangoes|fruit|flowers?|leaves|lemons?|guavas?)\b/i },
  { preset: 'pro-drum-beat', subject: 'tabla', subjects: ['tabla', 'dhol', 'mridangam', 'pakhawaj'], pattern: /\b(beat|beats|beating|played|plays|playing|struck|strikes|thumped|thumps)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tabla|dhol|mridangam|pakhawaj)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'egg', subjects: ['egg', 'eggs', 'bowl', 'pan'], pattern: /\b(cracked|cracks|cracking)\s+(?:the\s+|a\s+|an\s+)?(?:\w+\s+)?eggs?\b|\beggs?\s+(?:\w+ly\s+)?(cracked|cracks)\b[^.]*\b(?:pan|bowl|rim|edge)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'umbrella', subjects: ['umbrella', 'umbrellas'], pattern: /\b(opened|opens|opening|folded|folds|folding|shook|shakes|shaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?umbrellas?\b|\b(shook|shakes|shaking)\s+(?:the\s+)?(?:rain|water|drops?)\s+(?:from|off)\s+(?:the\s+|her\s+|his\s+)?umbrellas?\b/i },
  { preset: 'pro-water-drop', subject: 'umbrella', subjects: ['umbrella', 'umbrellas'], pattern: /\bumbrellas?\s+(?:\w+ly\s+)?(dripped|drips|dripping)\b/i },
  // Everyday home/market/river tellings stayed silent (probe
  // 2026-12-24: locked the bicycle, poured the soup, filled
  // the kettle at the sink, swept the veranda, raked the yard,
  // the river gurgled, branches swayed above the roof, shook
  // and climbed the mango tree, erased and wrote on the
  // board, children cheered, the shutters banged, drew the
  // curtains, counted out the change, weighed the fish at the
  // stall, drew the bucket up from the well, the well rope
  // creaked, steam hissed from the pot — all silent, while
  // credible own-made presets existed). Object/subject lists
  // are the guards: locking eyes, pouring her heart out,
  // sweeping a gaze across a room, raking over old memories,
  // a river of visitors, branches of government swaying,
  // shaking hands, climbing prices, erasing a record,
  // cheering her up, drawing the curtains on a project,
  // counting the change in the weather and weighing her
  // words earn none of these. A clicked mouse, a snore, a
  // human whistle and a blown-out candle stay honest silence
  // — no credible preset exists for them yet.
  { preset: 'pro-keys-jingle', subject: 'bicycle', subjects: ['bicycle', 'bicycles', 'bike', 'bikes', 'motorcycle', 'scooter', 'suitcase', 'trunk', 'chest', 'lock', 'locks'], pattern: /\b(locked|locks|locking|unlocked|unlocks|unlocking|chained|chains|chaining|unchained|unchains|unchaining)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bicycles?|bikes?|motorcycles?|scooters?|suitcases?|trunks?|chests?)\b/i },
  { preset: 'pro-water-flow', subject: 'soup', subjects: ['soup', 'dal', 'juice', 'broth', 'batter', 'bowl', 'bowls', 'cup', 'cups', 'glass', 'glasses'], pattern: /\b(poured|pours|pouring|ladled|ladles|ladling)\s+(?:the\s+|a\s+|her\s+|his\s+|out\s+the\s+)?(?:\w+\s+)?(?:soup|dal|juice|broth|lemonade)\b|\b(poured|pours|pouring)\s+(?:the\s+|a\s+)?(?:\w+\s+)?batter\b[^.]*\b(?:pan|tawa|griddle|mould|mold|tin)\b/i },
  { preset: 'pro-water-flow', subject: 'kettle', subjects: ['kettle', 'kettles', 'pot', 'pots', 'pan', 'pans', 'sink', 'tap'], pattern: /\b(filled|fills|filling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:kettles?|pots?|pans?)\b[^.]*\b(?:sink|tap|well|water|filter)\b/i },
  { preset: 'pro-broom-sweep', subject: 'veranda', subjects: ['veranda', 'verandah', 'yard', 'floor', 'floors', 'courtyard', 'steps', 'path', 'porch', 'balcony', 'terrace', 'broom'], pattern: /\b(swept|sweeps|sweeping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:verandas?|verandahs?|yards?|floors?|courtyards?|steps|paths?|porches|balcon(?:y|ies)|terraces?)\b(?![^.]*\b(?:gaze|eyes|glance)\b)/i },
  { preset: 'pro-leaf-rustle', subject: 'yard', subjects: ['yard', 'yards', 'garden', 'gardens', 'path', 'paths', 'rake'], pattern: /\b(raked|rakes|raking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:yards?|gardens?|paths?)\b/i },
  { preset: 'pro-water-flow', subject: 'river', subjects: ['river', 'rivers', 'canal', 'canals'], pattern: /\b(?:rivers?|canals?)\s+(?:\w+ly\s+)?(gurgled|gurgles|gurgling|babbled|babbles|babbling|murmured|murmurs|murmuring)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'branches', subjects: ['branch', 'branches', 'tree', 'trees', 'bamboo', 'leaves'], pattern: /\b(?:branches|trees|bamboo)\s+(?:\w+ly\s+)?(swayed|sways|swaying|rustled|rustles|rustling)\b[^.]*\b(?:roof|wind|breeze|storm|overhead|above|rain)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'tree', subjects: ['tree', 'trees', 'branch', 'branches', 'mango', 'mangoes'], pattern: /\b(shook|shakes|shaking|climbed|climbs|climbing)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:trees?|branches)\b/i },
  { preset: 'pro-marker-swipe', subject: 'board', subjects: ['board', 'boards', 'chalk', 'marker'], pattern: /\b(erased|erases|erasing|wiped|wipes|wiping)\s+(?:the\s+|a\s+)?(?:\w+\s+)?boards?\b(?!\s+of\s+directors)|\b(wrote|writes|writing|scribbled|scribbles|drew|draws|drawing)\b[^.]*\bon\s+(?:the\s+|a\s+)?(?:\w+\s+)?boards?\b/i },
  { preset: 'pro-crowd-cheer', subject: 'children', subjects: ['children', 'students', 'villagers', 'workers', 'people', 'boys', 'girls', 'crowd'], pattern: /\b(?:children|students|villagers|workers|people|boys|girls)\s+(?:\w+ly\s+)?(cheered|cheers|cheering|applauded|applauds|applauding|clapped|claps|clapping)\b(?!\s+(?:her|him|them|me|us)\s+(?:up|on)\b)|\bthey\s+(cheered|applauded|clapped)\s+(?:at|when|as)\b/i },
  { preset: 'pro-wood-knock', subject: 'shutters', subjects: ['shutter', 'shutters', 'window', 'windows'], pattern: /\bshutters?\s+(?:\w+ly\s+)?(banged|bangs|banging|slammed|slams|slamming)\b/i },
  { preset: 'pro-soft-slide', subject: 'curtains', subjects: ['curtain', 'curtains'], pattern: /\b(drew|draws|drawing|opened|opens|opening|closed|closes|closing|pulled|pulls|pulling)\s+(?:back\s+|aside\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?curtains?\b(?!\s+on\b)/i },
  { preset: 'pro-coin-drop', subject: 'change', subjects: ['change', 'coins', 'coin'], pattern: /\b(counted|counts|counting)\s+out\s+(?:the\s+|her\s+|his\s+)?change\b/i },
  { preset: 'pro-balance-shift', subject: 'fish', subjects: ['fish', 'rice', 'vegetables', 'mango', 'mangoes', 'potatoes', 'onions', 'grain', 'flour', 'sugar', 'scales', 'stall'], pattern: /\b(weighed|weighs|weighing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fish|rice|vegetables?|mangos?|mangoes|potatoes?|onions?|grain|flour|sugar)\b[^.]*\b(?:stall|market|shop|counter|scales?|balance)\b/i },
  { preset: 'pro-water-flow', subject: 'bucket', subjects: ['bucket', 'buckets', 'well', 'water'], pattern: /\b(drew|draws|drawing|hauled|hauls|hauling|lifted|lifts|lifting|raised|raises|raising)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?buckets?\b[^.]*\bwell\b/i },
  { preset: 'pro-wood-creak', subject: 'rope', subjects: ['rope', 'ropes', 'well', 'pulley'], pattern: /\b(?:well\s+)?ropes?\s+(?:\w+ly\s+)?(creaked|creaks|creaking|groaned|groans|groaning)\b/i },
  { preset: 'pro-cooking-steam', subject: 'steam', subjects: ['steam', 'pot', 'pots', 'kettle', 'rice', 'cooker'], pattern: /\bsteam\s+(?:\w+ly\s+)?(hissed|hisses|hissing)\b[^.]*\b(?:pots?|kettles?|rice|cookers?|pans?)\b/i },
  // Everyday transport/school/kitchen/market/river tellings
  // stayed silent (probe 2026-12-24: the bus doors hissed,
  // pressed the lift button, the ferry ramp clanged, the
  // teacher tapped the desk, students shuffled their chairs,
  // flipped through the textbook, underlined the answer,
  // snapped the pencil, the dosa sizzled on the tawa, lifted
  // the lid from the rice pot, set the plates on the table,
  // wiped the table, swept the crumbs, the shopkeeper weighed
  // the onions, folded the banknotes, zipped her purse, waves
  // slapped the jetty, the boat rocked at its mooring, pulled
  // the fish from the net, pushed the cart, photocopied the
  // form, wound the wall clock — all silent, while credible
  // own-made presets existed). Object/subject lists are the
  // guards: hissing at a driver, pressing the panic button,
  // tapping a foot under a desk, shuffling cabinet chairs,
  // flipping channels, underlining importance, snapping a
  // photo of a pencil, a dosa stall sizzling with gossip,
  // lifting the lid on corruption, plates setting the scene,
  // wiping tears at a table, crumbs of comfort, weighing a
  // decision, folding hands over banknotes, zipping lips,
  // waves of applause, a boat rocked by scandal, fish pulled
  // from a menu and pushing a cart of reform earn none of
  // these (scoped guards in figurativeSubject where the scan
  // could still reach them). An opened window, hung clothes,
  // a sealed envelope, a punched ticket and a pedalled
  // bicycle stay honest silence — no credible preset yet.
  { preset: 'pro-humidifier', subject: 'doors', subjects: ['door', 'doors'], pattern: /\b(?:bus|train|tram|coach|metro)\s+doors?\s+(?:\w+ly\s+)?(hissed|hisses|hissing)\b|\bdoors?\s+of\s+the\s+(?:bus|train|tram|coach|metro)\s+(?:\w+ly\s+)?(hissed|hisses|hissing)\b/i },
  { preset: 'pro-ui-toggle', subject: 'button', subjects: ['button', 'buttons'], pattern: /\b(pressed|presses|pressing|pushed|pushes|pushing)\s+(?:the\s+|a\s+)?(?:lift|elevator)\s+button\b|\b(pressed|presses|pressing|pushed|pushes|pushing)\s+(?:the\s+|a\s+)?button\b[^.]*\b(?:lift|elevator)\b/i },
  { preset: 'pro-metal-clatter', subject: 'ramp', subjects: ['ramp', 'ramps'], pattern: /\b(?:ferry\s+|ship\s+|loading\s+)?ramps?\s+(?:\w+ly\s+)?(clanged|clanks|clanging|rattled|rattles|rattling|thudded|thuds|thudding)\b|\b(lowered|lowers|lowering|raised|raises|raising|dropped|drops|dropping)\s+(?:the\s+|a\s+)?(?:ferry\s+|ship\s+|loading\s+)?ramps?\b/i },
  { preset: 'pro-wood-knock', subject: 'desk', subjects: ['desk', 'desks', 'table', 'tables'], pattern: /\b(tapped|taps|tapping|rapped|raps|rapping|knocked|knocks|knocking|banged|bangs|banging)\s+(?:on\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:desks?|tables?)\b(?!\s+of\s+contents)/i },
  { preset: 'pro-wood-creak', subject: 'chairs', subjects: ['chair', 'chairs', 'desk', 'desks', 'bench', 'benches'], pattern: /\b(shuffled|shuffles|shuffling|scraped|scrapes|scraping|dragged|drags|dragging|pushed|pushes|pushing|stacked|stacks|stacking)\s+(?:the\s+|a\s+|her\s+|his\s+|their\s+)?(?:\w+\s+)?(?:chairs?|desks?|bench(?:es)?)\b/i },
  { preset: 'pro-paper-turn', subject: 'book', subjects: ['book', 'books', 'textbook', 'textbooks', 'notebook', 'notebooks', 'register', 'registers', 'album', 'albums'], pattern: /\b(flipped|flips|flipping|leafed|leafs|leafing|thumbed|thumbs|thumbing)\s+through\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:textbooks?|books?|notebooks?|registers?|albums?)\b/i },
  { preset: 'pro-pen-stroke', subject: 'answer', subjects: ['answer', 'answers', 'word', 'words', 'line', 'lines', 'pen', 'pencil'], pattern: /\b(underlined|underlines|underlining)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:answers?|words?|lines?|names?|dates?|figures?)\b/i },
  { preset: 'pro-branch-snap', subject: 'pencil', subjects: ['pencil', 'pencils', 'stick', 'sticks', 'twig', 'twigs'], pattern: /\b(snapped|snaps|snapping|broke|breaks|breaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:pencils?|sticks?|twigs?)\b/i },
  { preset: 'pro-oil-sizzle', subject: 'dosa', subjects: ['dosa', 'dosas', 'pancake', 'pancakes', 'paratha', 'parathas', 'omelette', 'omelettes', 'tawa', 'pan', 'griddle'], pattern: /\b(?:dosas?|pancakes?|parathas?|omelettes?|omelets?|batter)\s+(?:\w+ly\s+)?(sizzled|sizzles|sizzling|spat|spits|crackled|crackles)\b[^.]*\b(?:tawa|pan|oil|ghee|griddle)\b|\b(flipped|flips|flipping|turned|turns|turning)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:dosas?|pancakes?|parathas?|omelettes?|omelets?)\b[^.]*\b(?:tawa|pan|griddle)\b/i },
  { preset: 'pro-metal-clatter', subject: 'lid', subjects: ['lid', 'lids', 'pot', 'pots', 'pan', 'pans'], pattern: /\b(lifted|lifts|lifting|raised|raises|raising|removed|removes|removing|took|takes|taking)\s+(?:off\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?lids?\b[^.]*\b(?:pots?|pans?|rice|curry|soup|dal|kettle)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'plates', subjects: ['plate', 'plates', 'bowl', 'bowls', 'cup', 'cups', 'dishes', 'table'], pattern: /\b(set|sets|setting|laid|lays|laying|placed|places|placing)\s+(?:out\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?(?:plates?|bowls?|cups?|dishes)\b[^.]*\btable\b/i },
  { preset: 'pro-soft-slide', subject: 'table', subjects: ['table', 'tables', 'counter', 'counters', 'desk', 'desks', 'cloth'], pattern: /\b(wiped|wipes|wiping)\s+(?:down\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?(?:tables?|counters?|desks?)\b/i },
  { preset: 'pro-broom-sweep', subject: 'crumbs', subjects: ['crumb', 'crumbs', 'table', 'floor', 'broom'], pattern: /\b(swept|sweeps|sweeping|brushed|brushes|brushing)\s+(?:up\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?crumbs?\b/i },
  { preset: 'pro-balance-shift', subject: 'onions', subjects: ['fish', 'rice', 'vegetables', 'mango', 'mangoes', 'potatoes', 'onions', 'grain', 'flour', 'sugar', 'dal', 'lentils', 'scales', 'stall'], pattern: /\b(?:shopkeepers?|vendors?|grocers?|stallholders?|sellers?)\s+(?:\w+ly\s+)?(weighed|weighs|weighing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:fish|rice|vegetables?|mangos?|mangoes|potatoes?|onions?|grain|flour|sugar|dal|lentils?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'banknotes', subjects: ['banknote', 'banknotes', 'notes', 'money', 'cash'], pattern: /\b(folded|folds|folding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:banknotes?|currency\s+notes?|rupee\s+notes?|taka\s+notes?)\b|\b(folded|folds|folding)\s+(?:the\s+|her\s+|his\s+)?notes\b[^.]*\b(?:pocket|wallet|purse)\b/i },
  { preset: 'pro-zipper', subject: 'purse', subjects: ['purse', 'purses', 'wallet', 'wallets', 'handbag', 'handbags'], pattern: /\b(zipped|zips|zipping|unzipped|unzips|unzipping)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:purses?|wallets?|handbags?)\b/i },
  { preset: 'pro-water-splash', subject: 'waves', subjects: ['wave', 'waves', 'jetty', 'pier', 'shore', 'hull', 'boat'], pattern: /\bwaves?\s+(?:\w+ly\s+)?(slapped|slaps|slapping|lapped|laps|lapping|splashed|splashes|splashing)\b[^.]*\b(?:jetty|pier|posts?|rocks?|shore|hull|boats?|bank)\b/i },
  { preset: 'pro-wood-creak', subject: 'boat', subjects: ['boat', 'boats', 'ferry', 'ship', 'ships', 'mooring', 'anchor'], pattern: /\b(?:boats?|ferry|ships?)\s+(?:\w+ly\s+)?(rocked|rocks|rocking|swayed|sways|swaying)\b[^.]*\b(?:mooring|anchor|jetty|pier|waves?|water|harbour|harbor)\b/i },
  { preset: 'pro-water-splash', subject: 'fish', subjects: ['fish', 'net', 'water', 'pond', 'river', 'boat'], pattern: /\b(pulled|pulls|pulling|lifted|lifts|lifting|hauled|hauls|hauling)\s+(?:the\s+|a\s+)?(?:\w+\s+)?fish\b[^.]*\b(?:net|water|river|pond|lake|sea|boat)\b/i },
  { preset: 'pro-wood-creak', subject: 'cart', subjects: ['cart', 'carts', 'wheel', 'wheels'], pattern: /\b(pushed|pushes|pushing|pulled|pulls|pulling|dragged|drags|dragging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:hand\s+)?carts?\b/i },
  { preset: 'pro-photocopier', subject: 'form', subjects: ['form', 'forms', 'document', 'documents', 'page', 'pages', 'photocopier', 'copier'], pattern: /\b(photocopied|photocopies|photocopying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:forms?|documents?|pages?|papers?|letters?|certificates?)\b|\b(copied|copies|copying)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:forms?|documents?|pages?)\b[^.]*\b(?:photocopier|copier)\b/i },
  { preset: 'pro-gear-turn', subject: 'clock', subjects: ['clock', 'clocks', 'watch', 'watches'], pattern: /\b(wound|winds|winding)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:clocks?|watch|watches)\b/i },
  // Everyday home/work/market tellings stayed silent (probe
  // 2026-12-25: she spun thread on the wheel, the ATM beeped,
  // the popcorn popped in the pot, they stacked the bricks,
  // loaded the sacks onto the cart, stapled the pages, tapped
  // her card and boarded, washed the rice — all silent, while
  // credible own-made presets existed; the children clapped,
  // she chained the bicycle, poured the batter and the umbrella
  // dripped likewise, fixed in their rules above). Object and
  // subject lists are the guards: spinning a tale, a beep of
  // approval, popping a question, odds stacked against her, a
  // loaded question, stapling a diet, tapping into savings and
  // washing her hands of the rice earn none of these. Hens
  // clucking, children singing, fireworks, hand ploughing,
  // sowing, harvesting, threshing and milking, a harmonium or
  // guitar, peeling, grating and squeezing stay honest silence
  // — no credible preset, and the machine presets would be the
  // wrong sound for hand work.
  { preset: 'pro-spinning-wheel', subject: 'thread', subjects: ['thread', 'yarn', 'wool', 'cotton', 'wheel'], pattern: /\b(spun|spins|spinning)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:thread|yarn|wool|cotton)\b|\bspinning\s+wheel\s+(?:\w+ly\s+)?(whirred|whirs|whirring|turned|turns|spun|spins)\b/i },
  { preset: 'pro-machine-beep', subject: 'atm', subjects: ['atm', 'atms'], pattern: /\batms?\s+(?:\w+ly\s+)?(beeped|beeps|beeping|chimed|chimes)\b|\bcash\s+machines?\s+(?:\w+ly\s+)?(beeped|beeps|beeping)\b/i },
  { preset: 'pro-fire-crackle', subject: 'popcorn', subjects: ['popcorn', 'corn'], pattern: /\bpopcorn\s+(?:\w+ly\s+)?(popped|pops|popping|crackled|crackles)\b/i },
  { preset: 'pro-stone-hit', subject: 'bricks', subjects: ['brick', 'bricks', 'block', 'blocks'], pattern: /\b(stacked|stacks|stacking|piled|piles|piling)\s+(?!against\b)(?:up\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?(?:bricks?|blocks?)\b/i },
  { preset: 'pro-cardboard-hit', subject: 'sacks', subjects: ['sack', 'sacks', 'bag', 'bags', 'crate', 'crates', 'basket', 'baskets', 'box', 'boxes', 'cart', 'truck', 'lorry', 'van'], pattern: /\b(loaded|loads|loading|unloaded|unloads|unloading|heaved|heaves|heaving|lifted|lifts|lifting)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:sacks?|bags?|crates?|baskets?|boxes?)\b[^.]*\b(?:cart|truck|lorry|boat|rickshaw|van)\b/i },
  { preset: 'pro-stamp', subject: 'pages', subjects: ['page', 'pages', 'paper', 'papers', 'document', 'documents', 'form', 'forms', 'report', 'reports', 'letter', 'letters'], pattern: /\b(stapled|staples|stapling)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:pages?|papers?|documents?|forms?|sheets?|reports?|letters?)\b/i },
  { preset: 'pro-ui-confirm', subject: 'card', subjects: ['card', 'cards'], pattern: /\b(tapped|taps|tapping)\s+(?:her|his|their)\s+(?:travel\s+|metro\s+|bus\s+|smart\s+)?card\b|\b(tapped|taps|tapping)\s+(?:the\s+)?(?:travel|metro|bus|smart)\s+card\b/i },
  { preset: 'pro-water-flow', subject: 'rice', subjects: ['rice', 'dal', 'lentils', 'vegetables'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:rice|dal|lentils?|vegetables?)\b/i },
  // Instrument/object tellings stayed silent (probe 2026-12-25,
  // ~130 everyday lines: he blended the mango juice in the
  // blender, she wrung the mop over the bucket, pressed the
  // sari with the hot iron, toasted the bread in the toaster,
  // filled the glasses with juice, filled the sink with soapy
  // water, the alarm clock buzzed, pumped air into the bicycle
  // tyre, cranked the handle of the pump, the metro doors
  // chimed, she pressed the bell for her stop, the cart wheels
  // rattled over the stones, workers loaded the crates onto
  // the lorry, she locked the drawer with the key, the swing
  // creaked on its chains, slammed the book shut, dropped the
  // book on the desk, the book thudded onto the table — all
  // silent, while credible own-made presets existed; ground
  // coffee beans and metro doors hissing likewise, fixed in
  // their rules above). Named instrument/object lists are the
  // guards: blending into a crowd, wringing her hands over a
  // mop, pressing a point with an iron will, toasting her
  // success, filling a silence, pumping iron, pressing a bell
  // curve, a drawer of memories and the book of his life earn
  // none of these. Radio/television, hand sawing, sanding and
  // planing, a sharpened pencil, a clicked mouse, pigeons
  // cooing, a bounced/kicked ball and a rocked cradle stay
  // honest silence — no credible preset yet.
  { preset: 'pro-blender', subject: 'blender', subjects: ['blender', 'blenders', 'juice', 'smoothie'], pattern: /\b(blended|blends|blending)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+){0,2}?(?:juice|smoothies?)\b/i },
  { preset: 'pro-mop-slosh', subject: 'mop', subjects: ['mop', 'mops', 'bucket'], pattern: /\b(wrung|wrings|wringing|squeezed|squeezes|squeezing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?mops?\b/i },
  { preset: 'pro-steam-iron', subject: 'iron', subjects: ['iron', 'irons', 'sari', 'shirt', 'shirts', 'clothes'], pattern: /\b(pressed|presses|pressing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:sari|shirts?|dresses?|clothes|cloth|trousers?|sleeves?|collars?)\b[^.]*\birons?\b/i },
  { preset: 'pro-toaster-pop', subject: 'toaster', subjects: ['toaster', 'toasters', 'bread', 'toast'], pattern: /\b(toasted|toasts|toasting)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:bread|buns?|slices?|toast)\b[^.]*\btoasters?\b/i },
  { preset: 'pro-water-flow', subject: 'glasses', subjects: ['glass', 'glasses', 'cup', 'cups', 'sink', 'basin', 'juice', 'water'], pattern: /\b(filled|fills|filling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:glasses?|cups?|sink|basin|jug|pitcher)\b[^.]*\bwith\b[^.]*\b(?:juice|water|milk|tea|coffee|lemonade)\b/i },
  { preset: 'pro-pump', subject: 'pump', subjects: ['pump', 'pumps', 'tyre', 'tire', 'bicycle'], pattern: /\b(pumped|pumps|pumping)\s+(?:the\s+|a\s+)?air\b[^.]*\b(?:tyres?|tires?|balls?|bicycle|bike)\b|\b(cranked|cranks|cranking)\s+(?:the\s+|a\s+)?(?:handle\b[^.]*\bpumps?\b|pump\s+handle\b)/i },
  { preset: 'pro-bike-bell', subject: 'bell', subjects: ['bell', 'bells', 'door', 'doors'], pattern: /\b(pressed|presses|pressing|pushed|pushes|pushing)\s+(?:the\s+|a\s+)?bells?\b(?!\s+curve)|\b(?:metro|train|tram)\s+doors?\s+(?:\w+ly\s+)?(chimed|chimes|chiming|dinged|dings)\b/i },
  { preset: 'pro-wood-creak', subject: 'cart', subjects: ['cart', 'carts', 'wheel', 'wheels', 'swing', 'swings'], pattern: /\b(?:cart|wagon)\s+wheels?\s+(?:\w+ly\s+)?(rattled|rattles|rattling|creaked|creaks|creaking|groaned|groans)\b|\bswings?\s+(?:\w+ly\s+)?(creaked|creaks|creaking|groaned|groans|groaning)\b/i },
  { preset: 'pro-keys-jingle', subject: 'drawer', subjects: ['drawer', 'drawers', 'cabinet', 'cupboard', 'key', 'keys'], pattern: /\b(locked|locks|locking|unlocked|unlocks|unlocking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:drawers?|cabinets?|cupboards?)\b(?!\s+of\s+(?:memories|secrets|dreams))[^.]*\bkeys?\b/i },
  { preset: 'pro-wood-knock', subject: 'book', subjects: ['book', 'books', 'desk', 'table'], pattern: /\b(slammed|slams|slamming)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?books?\b(?!\s+of\b)|\b(dropped|drops|dropping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?books?\b[^.]*\b(?:desk|table|floor)\b|\bbooks?\s+(?:\w+ly\s+)?(thudded|thuds|thudding|slammed|slams)\b/i },
  // Everyday hand-work tellings stayed silent (probe
  // 2026-12-25, ~160 everyday lines: she rolled the dough,
  // wiped the plates with the cloth, folded the clothes,
  // shook the blanket, brushed the dust from his shoes,
  // polished her shoes, pruned the branches, filled the
  // pitcher at the pump, worked the hand pump, lowered the
  // bucket into the well, underlined the title, tore the
  // page from the notebook, wiped the whiteboard, tapped
  // the blackboard with the chalk, punched holes in the
  // papers, the conductor punched her ticket, filed the
  // letters, counted the pages of the register, counted
  // the change into her palm, shook the coin box, tore the
  // ticket, pushed the handcart, pulled the rope of the
  // ferry, cut the wire with the pliers, welded the gate
  // frame, tapped her foot on the floor, swung on the
  // swing — all silent, while credible own-made presets
  // existed). Object/instrument lists are the guards:
  // rolling her eyes, folding her arms, shaking her head,
  // polishing her speech, pruning the budget, working the
  // crowd, lowering her voice, underlining the importance,
  // tearing a page from history, wiping her tears, filing
  // a complaint, counting her blessings, tearing the
  // ticket to fame, pushing her luck, pulling strings,
  // cutting corners, welding the team together and a mood
  // swinging earn none of these. Hens clucking, pigeons
  // cooing, a harmonium or guitar, hand sawing, sanding
  // and planing, grating, peeling, digging with a spade, a
  // sharpened pencil, a clicked mouse or pen, a sealed
  // envelope, a rocked cradle and a kicked/bounced ball
  // stay honest silence — no credible preset yet.
  { preset: 'pro-soft-slide', subject: 'dough', subjects: ['dough', 'flatbread', 'roti', 'chapati', 'pastry', 'board'], pattern: /\b(rolled|rolls|rolling)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:dough|flatbreads?|rotis?|chapatis?|pastry)\b/i },
  { preset: 'pro-soft-slide', subject: 'plates', subjects: ['plate', 'plates', 'cup', 'cups', 'bowl', 'bowls', 'dishes', 'cloth', 'towel'], pattern: /\b(wiped|wipes|wiping|dried|dries|drying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:plates?|cups?|bowls?|dishes|glasses)\b[^.]*\b(?:cloth|towel)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'clothes', subjects: ['clothes', 'shirt', 'shirts', 'sari', 'sheet', 'sheets', 'blanket', 'blankets', 'towel', 'towels'], pattern: /\b(folded|folds|folding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:clothes|shirts?|saris?|sheets?|blankets?|towels?)\b|\b(shook|shakes|shaking)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:blankets?|quilts?|sheets?|clothes|shirts?)\b(?!\s+of\s+(?:snow|silence|dust))/i },
  { preset: 'pro-broom-sweep', subject: 'shoes', subjects: ['shoe', 'shoes', 'boot', 'boots', 'dust'], pattern: /\b(brushed|brushes|brushing)\s+(?:the\s+|a\s+)?(?:dust|mud|dirt)\b[^.]*\b(?:shoes?|boots?|coat)\b|\b(brushed|brushes|brushing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:shoes?|boots?)\b/i },
  { preset: 'pro-soft-slide', subject: 'shoes', subjects: ['shoe', 'shoes', 'boot', 'boots', 'lamp', 'lamps', 'brass'], pattern: /\b(polished|polishes|polishing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:shoes?|boots?|lamps?|brass|silver|copper)\b/i },
  { preset: 'pro-branch-snap', subject: 'branches', subjects: ['branch', 'branches', 'twig', 'twigs', 'hedge', 'hedges'], pattern: /\b(pruned|prunes|pruning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:branches?|twigs?|hedges?|rose\s+bush(?:es)?)\b/i },
  { preset: 'pro-water-flow', subject: 'pitcher', subjects: ['pitcher', 'jug', 'bucket', 'bottle', 'pot', 'kettle', 'pump'], pattern: /\b(filled|fills|filling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:pitcher|jug|bucket|bottle|pot|kettle)\b[^.]*\bpumps?\b/i },
  { preset: 'pro-pump', subject: 'pump', subjects: ['pump', 'pumps'], pattern: /\b(worked|works|working|operated|operates|operating)\s+(?:the\s+|a\s+)?(?:hand\s+)?pumps?\b/i },
  { preset: 'pro-wood-creak', subject: 'bucket', subjects: ['bucket', 'buckets', 'well', 'rope', 'pulley'], pattern: /\b(lowered|lowers|lowering|let\s+down|dropped|drops|dropping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?buckets?\b[^.]*\bwells?\b/i },
  { preset: 'pro-pen-stroke', subject: 'title', subjects: ['title', 'titles', 'heading', 'headings', 'headline', 'headlines', 'pen', 'pencil'], pattern: /\b(underlined|underlines|underlining)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:titles?|headings?|headlines?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'page', subjects: ['page', 'pages', 'notebook', 'book', 'register', 'ledger'], pattern: /\b(tore|tears|tearing|ripped|rips|ripping)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?pages?\b[^.]*\b(?:notebooks?|books?|registers?|ledgers?)\b|\b(tore|tears|tearing|ripped|rips|ripping)\s+out\s+(?:the\s+|a\s+)?(?:\w+\s+)?pages?\b/i },
  { preset: 'pro-marker-swipe', subject: 'whiteboard', subjects: ['whiteboard', 'whiteboards', 'board', 'marker'], pattern: /\b(erased|erases|erasing|wiped|wipes|wiping|cleaned|cleans|cleaning)\s+(?:the\s+|a\s+)?(?:\w+\s+)?whiteboards?\b/i },
  { preset: 'pro-wood-knock', subject: 'blackboard', subjects: ['blackboard', 'blackboards', 'chalkboard', 'whiteboard', 'chalk'], pattern: /\b(tapped|taps|tapping|rapped|raps|rapping|knocked|knocks|knocking)\s+(?:on\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?(?:blackboards?|chalkboards?|whiteboards?)\b/i },
  { preset: 'pro-stamp', subject: 'ticket', subjects: ['ticket', 'tickets', 'paper', 'papers', 'page', 'pages', 'card', 'cards'], pattern: /\b(punched|punches|punching)\s+(?:the\s+|a\s+|her\s+|his\s+|their\s+)?(?:\w+\s+)?(?:holes?|tickets?|papers?|pages?|cards?)\b(?!\s+to\s+(?:fame|success))/i },
  { preset: 'pro-paper-shuffle', subject: 'letters', subjects: ['letter', 'letters', 'paper', 'papers', 'document', 'documents', 'cabinet', 'folder'], pattern: /\b(filed|files|filing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:letters?|papers?|documents?|forms?|receipts?)\b[^.]*\b(?:cabinet|drawer|folder|box)\b/i },
  { preset: 'pro-paper-turn', subject: 'pages', subjects: ['page', 'pages', 'register', 'ledger', 'notebook', 'book'], pattern: /\b(counted|counts|counting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?pages?\b[^.]*\b(?:registers?|ledgers?|notebooks?|books?)\b/i },
  { preset: 'pro-coin-drop', subject: 'change', subjects: ['change', 'coins', 'coin', 'palm', 'pocket'], pattern: /\b(counted|counts|counting)\s+(?:out\s+)?(?:the\s+|her\s+|his\s+)?change\b[^.]*\b(?:palm|hand|hands|pocket|purse)\b|\b(shook|shakes|shaking|rattled|rattles|rattling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:coin|money|collection|donation)\s+(?:box|tin|jar)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'ticket', subjects: ['ticket', 'tickets'], pattern: /\b(tore|tears|tearing|ripped|rips|ripping)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?tickets?\b(?!\s+to\s+(?:fame|success|fortune))/i },
  { preset: 'pro-wood-creak', subject: 'handcart', subjects: ['handcart', 'handcarts', 'wheelbarrow', 'wheelbarrows', 'trolley', 'trolleys', 'cart', 'carts'], pattern: /\b(pushed|pushes|pushing|pulled|pulls|pulling|dragged|drags|dragging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:handcarts?|hand\s+carts?|wheelbarrows?|trolleys?)\b/i },
  { preset: 'pro-wood-creak', subject: 'rope', subjects: ['rope', 'ropes', 'ferry', 'boat', 'well', 'pulley'], pattern: /\b(pulled|pulls|pulling|hauled|hauls|hauling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?ropes?\b[^.]*\b(?:ferry|boat|well|pulley|jetty)\b/i },
  { preset: 'pro-scissors-snip', subject: 'wire', subjects: ['wire', 'wires', 'pliers', 'scissors'], pattern: /\b(cut|cuts|cutting|snipped|snips|snipping|clipped|clips|clipping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?wires?\b[^.]*\bpliers\b/i },
  { preset: 'pro-arc-welder', subject: 'gate', subjects: ['gate', 'gates', 'frame', 'iron', 'steel', 'metal', 'pipe', 'pipes', 'rail', 'rails'], pattern: /\b(welded|welds|welding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+){0,2}?(?:gates?|frames?|iron|steel|metal|pipes?|rails?|grilles?|hinges?)\b/i },
  { preset: 'pro-footsteps', subject: 'foot', subjects: ['foot', 'feet', 'floor', 'ground'], pattern: /\b(tapped|taps|tapping)\s+(?:the\s+|a\s+|her\s+|his\s+|their\s+)?(?:\w+\s+)?(?:foot|feet)\b[^.]*\b(?:floor|ground|boards?|deck)\b/i },
  { preset: 'pro-wood-creak', subject: 'swing', subjects: ['swing', 'swings', 'tree', 'chains'], pattern: /\b(swung|swings|swinging)\s+(?:on\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?swings?\b|\bswings?\s+(?:\w+ly\s+)?(swung|swings|swinging)\b/i },
  // More everyday tellings stayed silent (probe 2026-12-25,
  // ~140 everyday lines: she ran the exhaust fan, served the
  // rice onto the plates, sprinkled salt, poured oil into the
  // pan, ground the pepper, closed the textbook, opened her
  // notebook, stapled the report, sorted the letters, stacked
  // the chairs, dragged the bench, packed the vegetables into
  // the bag, loaded the baskets onto the van, unloaded the
  // sacks, scanned the barcode, paid with the card, inserted
  // the card into the ATM, the driver honked at the rickshaw,
  // tied the boat to the post, fed the hens, played the drum,
  // made the bed, dusted the shelves, polished the brass lamp,
  // took a shower, washed her hair,
  // packed the suitcase, loaded the dishwasher — all silent,
  // while credible own-made presets existed; the fan/drum/
  // sprinkled/poured/ground/stapled/loaded/polished/chairs
  // object lists above were widened in the same round).
  // Object lists are the guards:
  // serving a sentence, sprinkling kindness, pouring her heart
  // out, grinding her teeth, closing the book on the subject,
  // opening the book of memories, stapling a diet, sorting the
  // problem, stacking the odds, dragging her feet, packing the
  // hall, loading a question, scanning the crowd, paying
  // attention, inserting a remark, honking at an idea, tying
  // the knot, feeding her curiosity, playing the waiting game,
  // making a bed of roses, dusting off old skills, polishing
  // her speech, a shower of praise, washing her hands of it,
  // turning a tap off (an established stop, not a start)
  // and packing a suitcase of memories earn none of these.
  // Hens clucking, pigeons cooing, a harmonium, hand sawing,
  // grating, peeling, squeezing, digging with a spade, a
  // sharpened pencil, a clicked mouse, a sealed envelope, an
  // opened window, a blown-out candle, combed hair, tied
  // shoelaces, a buttoned shirt, children singing and a cow
  // milked by hand stay honest silence — no credible preset yet.
  { preset: 'pro-ceramic-clink', subject: 'rice', subjects: ['rice', 'dal', 'curry', 'soup', 'plate', 'plates', 'bowl', 'bowls'], pattern: /\b(served|serves|serving|ladled|ladles|ladling|spooned|spoons|spooning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:rice|dal|curry|soup)\b[^.]*\b(?:plates?|bowls?)\b/i },
  { preset: 'pro-wood-knock', subject: 'textbook', subjects: ['textbook', 'textbooks', 'notebook', 'notebooks', 'book', 'books'], pattern: /\b(closed|closes|closing|shut|shuts|shutting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:textbooks?|notebooks?|books?)\b(?!\s+on\s+(?:that|the\s+(?:subject|matter|chapter|past)))/i },
  { preset: 'pro-paper-shuffle', subject: 'notebook', subjects: ['notebook', 'notebooks', 'textbook', 'textbooks', 'book', 'books', 'album', 'albums'], pattern: /\b(opened|opens|opening)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:notebooks?|textbooks?|books?|albums?)\b(?!\s+of\b)/i },
  { preset: 'pro-paper-shuffle', subject: 'letters', subjects: ['letter', 'letters', 'paper', 'papers', 'document', 'documents', 'envelope', 'envelopes'], pattern: /\b(sorted|sorts|sorting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:letters?|papers?|documents?|envelopes?|forms?|receipts?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'bag', subjects: ['bag', 'bags', 'sack', 'sacks', 'vegetable', 'vegetables'], pattern: /\b(packed|packs|packing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:vegetables?|mangoes|fruit|groceries|rice|clothes)\b[^.]*\b(?:bags?|sacks?|baskets?|boxes?)\b/i },
  { preset: 'pro-machine-beep', subject: 'barcode', subjects: ['barcode', 'barcodes', 'checkout', 'till'], pattern: /\b(scanned|scans|scanning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?barcodes?\b/i },
  { preset: 'pro-payment', subject: 'card', subjects: ['card', 'cards', 'counter', 'till', 'checkout'], pattern: /\b(paid|pays|paying)\s+(?:with|by)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cards?|phone)\b/i },
  { preset: 'pro-ui-confirm', subject: 'card', subjects: ['card', 'cards', 'atm', 'atms', 'machine'], pattern: /\b(inserted|inserts|inserting|put|puts|putting|slid|slides|sliding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?cards?\b[^.]*\b(?:atms?|cash\s+machines?|machines?)\b/i },
  { preset: 'pro-car-horn', subject: 'horn', subjects: ['horn', 'horns', 'rickshaw', 'car', 'cars', 'bus', 'truck', 'van'], pattern: /\b(honked|honks|honking|tooted|toots|tooting|blared|blares|blaring)\s+at\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:rickshaws?|cars?|bus|buses|trucks?|vans?|cyclists?|pedestrians?|carts?)\b/i },
  { preset: 'pro-wood-creak', subject: 'boat', subjects: ['boat', 'boats', 'ferry', 'rope', 'post', 'jetty', 'pier'], pattern: /\b(tied|ties|tying|moored|moors|mooring)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:boats?|ferry)\b[^.]*\b(?:posts?|jetty|pier|dock|bank|tree)\b/i },
  { preset: 'pro-sand-drop', subject: 'hens', subjects: ['hen', 'hens', 'chicken', 'chickens', 'duck', 'ducks', 'bird', 'birds', 'grain'], pattern: /\b(fed|feeds|feeding)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:hens?|chickens?|ducks?|birds?|pigeons?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'bed', subjects: ['bed', 'beds', 'sheet', 'sheets', 'blanket', 'blankets'], pattern: /\b(made|makes|making)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?beds?\b(?!\s+of\b)/i },
  { preset: 'pro-soft-slide', subject: 'shelves', subjects: ['shelf', 'shelves', 'desk', 'desks', 'table', 'tables', 'cloth'], pattern: /\b(dusted|dusts|dusting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:shelves|shelf|desks?|tables?|cabinets?|mantel)\b/i },
  { preset: 'pro-shower-spray', subject: 'shower', subjects: ['shower', 'showers'], pattern: /\b(took|takes|taking|had|has|having)\s+(?:a\s+|the\s+|her\s+|his\s+)?(?:\w+\s+)?showers?\b(?!\s+of\b)/i },
  { preset: 'pro-water-flow', subject: 'hair', subjects: ['hair', 'shampoo', 'tap', 'shower'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?hair\b(?!\s+(?:salon|dresser|dryer))/i },
  { preset: 'pro-leaf-rustle', subject: 'suitcase', subjects: ['suitcase', 'suitcases', 'bag', 'bags', 'backpack', 'backpacks'], pattern: /\b(packed|packs|packing|unpacked|unpacks|unpacking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:suitcases?|bags?|backpacks?)\b(?!\s+of\b)/i },
  { preset: 'pro-ceramic-clink', subject: 'dishwasher', subjects: ['dishwasher', 'dishwashers', 'plate', 'plates', 'dishes', 'cup', 'cups'], pattern: /\b(loaded|loads|loading|unloaded|unloads|unloading)\s+(?:the\s+|a\s+)?(?:\w+\s+)?dishwashers?\b|\b(loaded|loads|loading)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:plates?|dishes|cups?|bowls?)\b[^.]*\bdishwashers?\b/i },
  // More everyday tellings stayed silent (probe 2026-12-25,
  // ~150 everyday lines: swept the stairs, hung the curtains,
  // nailed the picture, sprayed water on the seedlings, washed
  // the bicycle, wiped the mirror, shook the rug, opened the
  // cash box, knocked on the window pane, tapped the glass jar,
  // scooped rice, served tea, typed the password, photocopied
  // the notes, plugged in the charger, set the alarm clock,
  // highlighted the lines, ran up the stairs, dived into the
  // pond, swam across the river, fed the goat, filled the lamp
  // with oil, wrung the towel, soaked the clothes, filtered the
  // water, crushed the garlic, sifted the flour, pulled the
  // weeds, picked tomatoes, cut grass with the sickle, trimmed
  // his nails, draped the sari, walked on gravel and through
  // dry leaves, stepped into the puddle, tied the bundle,
  // pulled the suitcase, lifted the sack, shovelled sand, ran
  // the sewing machine, pressed the doorbell, opened the
  // pressure cooker, rolled the mat, spread the bedsheet,
  // dusted the ceiling fan, cleaned the fish tank, repotted
  // the seedling — all silent, while credible own-made presets
  // existed). Object/instrument lists are the guards: sweeping
  // an election, hanging her head, nailing the interview,
  // spraying perfume, washing her hands of it, wiping the slate
  // clean, shaking his head, opening the book of memories,
  // knocking on wood for luck, tapping her foot, scooping a
  // prize, serving a sentence, typing a lie, photocopying a
  // memory, plugging a leak, setting alarm bells ringing,
  // highlighting her hair, running a meeting, diving into work,
  // swimming in debt, feeding her curiosity, filling the
  // silence, wringing her hands, soaking up praise, filtering
  // the news, crushing her hopes, sifting through evidence,
  // pulling strings, picking a fight, cutting corners, trimming
  // the budget, draping herself in glory, walking on eggshells,
  // stepping into a role, tying the knot, pulling her leg,
  // lifting spirits, shovelling blame, running the show,
  // pressing her luck, opening old wounds, rolling her eyes,
  // spreading rumours, dusting off old skills, cleaning up her
  // act and repotting a rumour earn none of these. Brushed
  // teeth by hand, an opened/closed window, a sealed/posted
  // letter, collected eggs, mixed cement, a blown-up balloon,
  // husked/scraped coconut and sorted fish stay honest silence.
  { preset: 'pro-broom-sweep', subject: 'stairs', subjects: ['stairs', 'staircase', 'steps', 'landing', 'broom'], pattern: /\b(swept|sweeps|sweeping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:stairs|staircase|landing)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'curtains', subjects: ['curtain', 'curtains', 'sari', 'shawl', 'scarf', 'cloth'], pattern: /\b(hung|hangs|hanging|draped|drapes|draping)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:curtains?|saris?|shawls?|scarfs?|scarves)\b/i },
  { preset: 'pro-steel-strike', subject: 'picture', subjects: ['picture', 'pictures', 'board', 'sign', 'plank', 'shelf', 'nail', 'hammer'], pattern: /\b(nailed|nails|nailing)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:pictures?|boards?|signs?|planks?|shelves|shelf)\b/i },
  { preset: 'pro-water-flow', subject: 'seedlings', subjects: ['water', 'seedling', 'seedlings', 'plant', 'plants', 'crop', 'crops', 'bicycle', 'car', 'scooter', 'rickshaw'], pattern: /\b(sprayed|sprays|spraying)\s+(?:the\s+|a\s+)?(?:water\s+)?(?:on\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?(?:seedlings?|plants?|crops?|vegetables?)\b|\b(washed|washes|washing|rinsed|rinses|rinsing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bicycles?|bikes?|cars?|scooters?|rickshaws?)\b/i },
  { preset: 'pro-soft-slide', subject: 'mirror', subjects: ['mirror', 'mirrors', 'window', 'windows', 'glass', 'screen', 'cloth'], pattern: /\b(wiped|wipes|wiping|cleaned|cleans|cleaning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:mirrors?|windows?|glass|screens?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'rug', subjects: ['rug', 'rugs', 'mat', 'mats', 'carpet', 'carpets'], pattern: /\b(shook|shakes|shaking)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:rugs?|mats?|carpets?)\b/i },
  { preset: 'pro-cash-register', subject: 'cash', subjects: ['cash', 'till', 'tills', 'drawer', 'drawers'], pattern: /\b(opened|opens|opening)\s+(?:the\s+|a\s+|her\s+|his\s+)?cash\s+(?:box|drawer|till|register)\b(?!\s+of\b)/i },
  { preset: 'pro-glass-tap', subject: 'window', subjects: ['window', 'windows', 'pane', 'panes', 'glass', 'jar', 'jars', 'bottle', 'bottles'], pattern: /\b(knocked|knocks|knocking|rapped|raps|rapping)\s+(?:on\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?(?:windows?|panes?|glass)\b|\b(tapped|taps|tapping)\s+(?:on\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:glass\s+)?(?:jars?|bottles?|tumblers?)\b/i },
  { preset: 'pro-sand-drop', subject: 'rice', subjects: ['rice', 'grain', 'sand', 'soil', 'flour', 'seedling', 'seedlings'], pattern: /\b(scooped|scoops|scooping|shovelled|shovels|shovelling|shoveled|shoveling)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:rice|grain|sand|soil|flour|earth)\b|\b(sifted|sifts|sifting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:flour|rice|sand)\b|\b(repotted|repots|repotting|potted|pots|potting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:seedlings?|plants?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'tea', subjects: ['tea', 'coffee', 'cup', 'cups', 'guest', 'guests'], pattern: /\b(served|serves|serving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tea|coffee)\b[^.]*\b(?:guests?|cups?|table|visitors?|customers?)\b/i },
  { preset: 'pro-typewriter-clack', subject: 'password', subjects: ['password', 'passwords', 'keyboard', 'laptop', 'essay', 'notes'], pattern: /\b(typed|types|typing)\s+(?:in\s+|up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:passwords?|pins?|codes?|essays?|notes?)\b/i },
  { preset: 'pro-photocopier', subject: 'notes', subjects: ['notes', 'handout', 'handouts', 'worksheet', 'worksheets', 'photocopier', 'copier'], pattern: /\b(photocopied|photocopies|photocopying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:notes?|handouts?|worksheets?|sheets?)\b/i },
  { preset: 'pro-ui-toggle', subject: 'charger', subjects: ['charger', 'chargers', 'phone', 'phones', 'plug'], pattern: /\b(plugged|plugs|plugging)\s+(?:in\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:chargers?|phones?)\b/i },
  { preset: 'pro-gear-turn', subject: 'alarm', subjects: ['alarm', 'clock', 'clocks'], pattern: /\b(set|sets|setting|wound|winds|winding)\s+(?:the\s+|a\s+|her\s+|his\s+)?alarm\s+clocks?\b|\b(set|sets|setting)\s+(?:the\s+|a\s+|her\s+|his\s+)?alarm\s+(?:for|at)\b/i },
  { preset: 'pro-pen-stroke', subject: 'lines', subjects: ['line', 'lines', 'passage', 'book', 'marker', 'highlighter'], pattern: /\b(highlighted|highlights|highlighting|underlined|underlines|underlining)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:lines?|passages?|words?|text)\b/i },
  { preset: 'pro-footsteps', subject: 'stairs', subjects: ['stairs', 'staircase', 'steps', 'gravel', 'path'], pattern: /\b(ran|runs|running|climbed|climbs|climbing|hurried|hurries|hurrying)\s+(?:up|down)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:stairs|staircase|steps)\b|\b(walked|walks|walking|crunched|crunches|crunching)\s+(?:on|over|along|through)\s+(?:the\s+|a\s+)?(?:\w+\s+)?gravel\b/i },
  { preset: 'pro-water-splash', subject: 'pond', subjects: ['pond', 'river', 'lake', 'pool', 'puddle', 'puddles', 'water'], pattern: /\b(dived|dives|diving|jumped|jumps|jumping|leapt|leaps|leaping)\s+(?:into|in)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:pond|river|lake|pool|water)\b|\b(stepped|steps|stepping|stamped|stamps|stamping)\s+(?:into|in)\s+(?:the\s+|a\s+)?(?:\w+\s+)?puddles?\b/i },
  { preset: 'pro-water-flow', subject: 'river', subjects: ['river', 'pond', 'lake', 'water', 'goat', 'goats'], pattern: /\b(swam|swims|swimming)\s+(?:across|through|in)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:river|pond|lake|water)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'goat', subjects: ['goat', 'goats', 'leaves', 'weed', 'weeds', 'tomato', 'tomatoes', 'chilli', 'chillies', 'mango', 'mangoes'], pattern: /\b(fed|feeds|feeding)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:goats?|cows?|buffalo(?:es)?)\b[^.]*\b(?:leaves|grass|hay|fodder)\b|\b(pulled|pulls|pulling)\s+(?:up\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?weeds?\b|\b(picked|picks|picking|harvested|harvests|harvesting|collected|collects|collecting|gathered|gathers|gathering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tomatoes|chillies|chilis|mangoes|vegetables?|herbs?|leaves)\b|\b(walked|walks|walking|crunched|crunches|crunching)\s+(?:through|over|on)\s+(?:the\s+|a\s+)?(?:dry\s+|fallen\s+)?leaves\b/i },
  { preset: 'pro-water-flow', subject: 'lamp', subjects: ['lamp', 'lamps', 'lantern', 'lanterns', 'oil', 'towel', 'clothes', 'rice', 'water', 'tank', 'vase'], pattern: /\b(filled|fills|filling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:lamps?|lanterns?)\b[^.]*\b(?:oil|kerosene)\b|\b(wrung|wrings|wringing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:towels?|cloth|clothes|shirts?|saris?)\b|\b(soaked|soaks|soaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:clothes|rice|dal|lentils?|beans?|chickpeas?)\b|\b(filtered|filters|filtering)\s+(?:the\s+|a\s+)?(?:\w+\s+)?water\b|\b(cleaned|cleans|cleaning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:fish\s+)?tanks?\b|\b(changed|changes|changing)\s+(?:the\s+|a\s+)?water\b[^.]*\b(?:vases?|tanks?|bowls?|buckets?)\b|\b(washed|washes|washing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?face\b/i },
  { preset: 'pro-wood-knock', subject: 'garlic', subjects: ['garlic', 'ginger', 'spice', 'spices', 'stone', 'mortar'], pattern: /\b(crushed|crushes|crushing|pounded|pounds|pounding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:garlic|ginger|spices?)\b/i },
  { preset: 'pro-scissors-snip', subject: 'grass', subjects: ['grass', 'sickle', 'nail', 'nails', 'clipper'], pattern: /\b(cut|cuts|cutting)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:grass|reeds?|stalks?)\b[^.]*\b(?:sickles?|scythes?)\b|\b(trimmed|trims|trimming|clipped|clips|clipping)\s+(?:the\s+|a\s+|her\s+|his\s+|their\s+)?(?:\w+\s+)?nails?\b/i },
  { preset: 'pro-wood-creak', subject: 'bundle', subjects: ['bundle', 'bundles', 'sticks', 'suitcase', 'suitcases', 'rope'], pattern: /\b(tied|ties|tying)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?bundles?\b[^.]*\b(?:sticks?|firewood|straw|reeds?|bamboo)\b|\b(pulled|pulls|pulling|dragged|drags|dragging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?suitcases?\b/i },
  { preset: 'pro-cardboard-hit', subject: 'sack', subjects: ['sack', 'sacks', 'bag', 'bags', 'crate', 'crates', 'box', 'boxes'], pattern: /\b(lifted|lifts|lifting|heaved|heaves|heaving|hoisted|hoists|hoisting)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:sacks?|bags?|crates?|boxes?)\b/i },
  { preset: 'pro-sewing-machine', subject: 'sewing', subjects: ['sewing', 'machine'], pattern: /\b(ran|runs|running|operated|operates|operating)\s+(?:the\s+|a\s+|her\s+|his\s+)?sewing\s+machine\b/i },
  { preset: 'pro-doorbell', subject: 'doorbell', subjects: ['doorbell', 'doorbells'], pattern: /\b(pressed|presses|pressing|pushed|pushes|pushing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?doorbells?\b/i },
  { preset: 'pro-cooking-steam', subject: 'cooker', subjects: ['cooker', 'cookers', 'steam', 'pot', 'pots'], pattern: /\b(opened|opens|opening)\s+(?:the\s+|a\s+|her\s+|his\s+)?pressure\s+cookers?\b/i },
  { preset: 'pro-leaf-rustle', subject: 'mat', subjects: ['mat', 'mats', 'carpet', 'carpets', 'bedsheet', 'blanket', 'blankets', 'pillow', 'pillows'], pattern: /\b(rolled|rolls|rolling|unrolled|unrolls|unrolling)\s+(?:up\s+|out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:mats?|carpets?|rugs?)\b|\b(spread|spreads|spreading)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bedsheets?|sheets?|blankets?|quilts?)\b|\b(tucked|tucks|tucking)\s+(?:in\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:blankets?|sheets?|quilts?)\b|\b(fluffed|fluffs|fluffing)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?pillows?\b/i },
  { preset: 'pro-soft-slide', subject: 'fan', subjects: ['fan', 'fans', 'blind', 'blinds', 'cloth'], pattern: /\b(dusted|dusts|dusting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+){0,2}?(?:fans?|blinds?|lampshades?)\b/i },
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
  { preset: 'pro-metal-clatter', subject: 'chain', subjects: ['chain', 'chains'], pattern: /\bchains?\s+(?:\w+ly\s+)?(clattered|clatters|rattled|rattles|clanked|clanks|clinked|clinks|clicked|clicks|clicking)\b/i },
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
  { preset: 'pro-alarm-ring', subject: 'alarm', subjects: ['alarm', 'alarms'], pattern: /\balarms?\s+(?:clock\s+)?(?:\w+ly\s+)?(rang|rings|ringing|blared|blares|sounded|sounds|wailed|wails|beeped|beeps|buzzed|buzzes|buzzing)\b/i },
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
  { preset: 'pro-fan', subject: 'fan', subjects: ['fan', 'fans'], pattern: /\bfans?\s+(?:\w+ly\s+)?(whirred|whirs|whirring|hummed|hums|humming|spun|spins|spinning|rattled|rattles|ran|runs|running)\b/i },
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
  { preset: 'pro-printer', subject: 'printer', subjects: ['printer', 'printers'], pattern: /\bprinters?\s+(?:\w+ly\s+)?(printed|prints|printing|whirred|whirs|clicked|clicks|clacked|clacks|clattered|clatters|churned|churns|fed|feeds|hummed|hums)\b/i },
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
  // Instrument tellings stayed silent (probe 2026-12-25: brushed
  // her teeth with the electric toothbrush, shaved with the
  // electric razor, dried her hair with the hair dryer, heated
  // the soup in the microwave, printed the boarding pass, the
  // scanner scanned the passport, the bicycle bell dinged, ice
  // cubes clinked in the jug, lit the bonfire — all silent,
  // while credible own-made presets existed). The named
  // instrument/object is the guard: brushing teeth, shaving,
  // drying hair with a towel, heating an argument, printing in
  // memory, scanning the crowd, a bell curve, breaking the ice
  // and lighting a fire under the team earn none of these.
  // Opening a can with a can opener stays silent by the earlier
  // design: it may be manual, only its whirr/switch earns it.
  { preset: 'pro-electric-toothbrush', subject: 'toothbrush', subjects: ['toothbrush', 'toothbrushes'], pattern: /\b(brushed|brushes|brushing|used|uses|using)\b[^.]*\belectric\s+toothbrush(?:es)?\b/i },
  { preset: 'pro-electric-razor', subject: 'razor', subjects: ['razor', 'razors'], pattern: /\b(shaved|shaves|shaving|used|uses|using)\b[^.]*\belectric\s+razors?\b/i },
  { preset: 'pro-hair-dryer', subject: 'dryer', subjects: ['dryer', 'dryers'], pattern: /\b(dried|dries|drying|used|uses|using)\b[^.]*\bhair\s+dryers?\b/i },
  { preset: 'pro-microwave', subject: 'microwave', subjects: ['microwave', 'microwaves'], pattern: /\b(heated|heats|heating|warmed|warms|warming|reheated|reheats|reheating)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:soup|rice|leftovers|dinner|meal|food|popcorn|milk|tea|coffee|curry|dal|bread)\b[^.]*\bmicrowaves?\b|\bmicrowaves?\s+(?:\w+ly\s+)?(heated|heats|warmed|warms)\b/i },
  { preset: 'pro-printer', subject: 'printer', subjects: ['printer', 'printers', 'pass', 'passes'], pattern: /\b(printed|prints|printing)\s+(?:the\s+|a\s+|her\s+|his\s+)?boarding\s+pass(?:es)?\b/i },
  { preset: 'pro-document-scanner', subject: 'passport', subjects: ['passport', 'passports', 'document', 'documents', 'page', 'pages', 'photo', 'photos', 'receipt', 'receipts', 'certificate', 'certificates', 'form', 'forms'], pattern: /\bscanners?\s+(?:\w+ly\s+)?(scanned|scans|scanning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:passports?|documents?|pages?|photos?|photographs?|receipts?|certificates?|forms?)\b/i },
  { preset: 'pro-bike-bell', subject: 'bell', subjects: ['bell', 'bells'], pattern: /\b(?:bicycle|bike)\s+bells?\s+(?:\w+ly\s+)?(dinged|dings|dinging|rang|rings|chimed|chimes)\b/i },
  { preset: 'pro-glass-tap', subject: 'ice', subjects: ['ice', 'glass', 'glasses', 'jug', 'jugs'], pattern: /\bice\s+cubes?\s+(?:\w+ly\s+)?(clinked|clinks|clinking|clattered|clatters|rattled|rattles)\b/i },
  { preset: 'pro-match-strike', subject: 'bonfire', subjects: ['bonfire', 'bonfires', 'campfire', 'campfires'], pattern: /\b(lit|lights|lighting|lighted)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bonfires?|campfires?)\b|\b(lit|lights|lighting|lighted)\s+(?:the\s+|a\s+)?fire\s+in\s+(?:the\s+)?(?:hearth|fireplace)\b/i },
  // More everyday tellings stayed silent (probe 2026-12-25,
  // ~190 everyday lines: dusted the bookshelf, polished the
  // table, chopped the tomatoes, stirred the lentils, served
  // the curry, flipped the omelette, filled the water bottle,
  // buttered the toast, planted the sapling, painted the wall,
  // erased the pencil mark, underlined the sentence, washed
  // the socks, fed the cat and dog, brushed the dog, came down
  // the stairs, tapped her fingers on the table, charged his
  // phone, plugged in the laptop, switched off the fan, turned
  // on the television, steamed the rice, fried the fish,
  // roasted the peanuts, dried the plates, closed the umbrella,
  // collected rainwater, weighed the rice, measured the flour,
  // poured rice into the sack, tied the sack, clapped to the
  // music, lifted the heavy box — all silent, while credible
  // own-made presets existed; served curry needed plates named,
  // fried fish needed oil or pan named, weighed rice needed
  // scales or market named, and lifted box never matched
  // because boxes? does not match box). Object lists are the
  // guards: polishing a speech, chopping her words, serving a
  // sentence, flipping through channels, filling the silence,
  // planting an idea, painting the town, erasing a record,
  // underlining importance, washing her hands of it, feeding
  // curiosity, brushing teeth by hand, charging at a crowd,
  // switching topics, steaming with anger, frying her nerves,
  // roasting critics, drying her hair with a towel, closing an
  // umbrella of protection, weighing her words, measuring her
  // words, pouring her heart out, tying the knot, clapping her
  // on the back and lifting spirits earn none of these. Hens
  // clucking, pigeons cooing, crow cawing, donkey braying,
  // harmonium/guitar/flute/piano/violin, children singing,
  // whistled tune, sawed plank, sharpened knife/pencil,
  // clicked mouse, rocked cradle, kicked/bounced ball, peeled
  // potatoes, grated coconut, squeezed lemon, milked cow by
  // hand, sealed/posted letter, opened/closed window or door,
  // sanded table, taped parcel, hung wet clothes, dug soil and
  // blew out candle stay honest silence by earlier design.
  { preset: 'pro-soft-slide', subject: 'bookshelf', subjects: ['bookshelf', 'bookshelves', 'table', 'tables', 'desk', 'desks', 'cabinet', 'cabinets', 'cloth'], pattern: /\b(dusted|dusts|dusting|polished|polishes|polishing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bookshelves|bookshelf|tables?|desks?|cabinets?)\b/i },
  { preset: 'pro-wood-knock', subject: 'tomatoes', subjects: ['tomato', 'tomatoes', 'cucumber', 'cucumbers', 'cabbage', 'cauliflower', 'board'], pattern: /\b(chopped|chops|chopping|diced|dices|dicing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tomatoes|cucumbers?|cabbage|cauliflower)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'lentils', subjects: ['lentil', 'lentils', 'bean', 'beans', 'chickpea', 'chickpeas', 'porridge', 'pot', 'pots', 'spoon'], pattern: /\b(stirred|stirs|stirring)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:lentils?|beans?|chickpeas?|porridge|oats)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'curry', subjects: ['curry', 'dal', 'soup', 'rice', 'plate', 'plates', 'bowl', 'bowls'], pattern: /\b(served|serves|serving|ladled|ladles|ladling|spooned|spoons|spooning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:curry|dal|soup|rice)\b(?!\s+of\b)/i },
  { preset: 'pro-oil-sizzle', subject: 'omelette', subjects: ['omelette', 'omelettes', 'omelet', 'omelets', 'pancake', 'pancakes', 'dosa', 'dosas', 'pan'], pattern: /\b(flipped|flips|flipping|turned|turns|turning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:omelettes?|omelets?|pancakes?|dosas?)\b/i },
  { preset: 'pro-water-flow', subject: 'bottle', subjects: ['bottle', 'bottles', 'water', 'tap'], pattern: /\b(filled|fills|filling)\s+(?:the\s+|a\s+|her\s+|his\s+)?water\s+bottles?\b|\b(filled|fills|filling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?bottles?\b[^.]*\b(?:water|tap)\b/i },
  { preset: 'pro-soft-slide', subject: 'toast', subjects: ['toast', 'bread', 'roll', 'rolls', 'butter', 'knife'], pattern: /\b(buttered|butters|buttering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:toast|bread|rolls?)\b/i },
  { preset: 'pro-sand-drop', subject: 'sapling', subjects: ['sapling', 'saplings', 'seedling', 'seedlings', 'tree', 'trees', 'seed', 'seeds', 'soil'], pattern: /\b(planted|plants|planting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:saplings?|seedlings?|trees?|seeds?)\b/i },
  { preset: 'pro-soft-slide', subject: 'wall', subjects: ['wall', 'walls', 'door', 'doors', 'fence', 'fences', 'gate', 'gates', 'brush'], pattern: /\b(painted|paints|painting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:walls?|doors?|fences?|gates?)\b/i },
  { preset: 'pro-marker-swipe', subject: 'mark', subjects: ['mark', 'marks', 'word', 'words', 'line', 'lines', 'pencil', 'eraser'], pattern: /\b(erased|erases|erasing|rubbed|rubs|rubbing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:pencil\s+)?(?:marks?|words?|lines?|answers?|names?)\b/i },
  { preset: 'pro-pen-stroke', subject: 'sentence', subjects: ['sentence', 'sentences', 'paragraph', 'paragraphs', 'heading', 'headings', 'book', 'marker', 'highlighter'], pattern: /\b(underlined|underlines|underlining|highlighted|highlights|highlighting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:sentences?|paragraphs?|headings?)\b/i },
  { preset: 'pro-water-flow', subject: 'socks', subjects: ['sock', 'socks', 'towel', 'towels', 'handkerchief', 'handkerchiefs', 'clothes'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:socks|towels?|handkerchiefs?|underwear)\b/i },
  { preset: 'pro-sand-drop', subject: 'cat', subjects: ['cat', 'cats', 'dog', 'dogs', 'puppy', 'puppies', 'kitten', 'kittens', 'bowl', 'bowls'], pattern: /\b(fed|feeds|feeding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cats?|dogs?|pupp(?:y|ies)|kittens?)\b|\b(filled|fills|filling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:dog|cat)\s+bowls?\b/i },
  { preset: 'pro-soft-slide', subject: 'dog', subjects: ['dog', 'dogs', 'cat', 'cats', 'horse', 'horses', 'brush'], pattern: /\b(brushed|brushes|brushing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:dogs?|cats?|horses?)\b/i },
  { preset: 'pro-footsteps', subject: 'stairs', subjects: ['stairs', 'staircase', 'steps'], pattern: /\b(came|comes|coming|walked|walks|walking|hurried|hurries|hurrying|ran|runs|running)\s+(?:up|down)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:stairs|staircase|steps)\b/i },
  { preset: 'pro-wood-knock', subject: 'fingers', subjects: ['finger', 'fingers', 'table', 'tables', 'desk', 'desks'], pattern: /\b(tapped|taps|tapping|drummed|drums|drumming)\s+(?:her\s+|his\s+|their\s+|the\s+)?fingers\b/i },
  { preset: 'pro-charge-up', subject: 'phone', subjects: ['phone', 'phones', 'laptop', 'laptops', 'tablet', 'tablets', 'battery', 'batteries'], pattern: /\b(charged|charges|charging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:phones?|laptops?|tablets?)\b/i },
  { preset: 'pro-ui-toggle', subject: 'laptop', subjects: ['laptop', 'laptops', 'tablet', 'tablets', 'computer', 'computers', 'plug'], pattern: /\b(plugged|plugs|plugging)\s+(?:in\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:laptops?|tablets?|computers?)\b/i },
  { preset: 'pro-ui-toggle', subject: 'fan', subjects: ['fan', 'fans', 'television', 'televisions', 'tv', 'radio', 'radios', 'switch'], pattern: /\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:on|off)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:fans?|televisions?|tv|radios?)\b|\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:fans?|televisions?|tv|radios?)\s+(?:on|off)\b/i },
  { preset: 'pro-cooking-steam', subject: 'rice', subjects: ['rice', 'vegetable', 'vegetables', 'dumpling', 'dumplings', 'idli', 'steam', 'pot', 'pots'], pattern: /\b(steamed|steams|steaming)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:rice|vegetables?|dumplings?|idlis?|momos?)\b/i },
  { preset: 'pro-oil-sizzle', subject: 'fish', subjects: ['fish', 'egg', 'eggs', 'potato', 'potatoes', 'onion', 'onions', 'chicken', 'pan', 'oil'], pattern: /\b(fried|fries|frying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+){0,2}?(?:fish|eggs?|potatoes?|onions?|chicken|meat|food)\b/i },
  { preset: 'pro-oil-sizzle', subject: 'peanuts', subjects: ['peanut', 'peanuts', 'seed', 'seeds', 'corn', 'spice', 'spices', 'pan'], pattern: /\b(roasted|roasts|roasting|toasted|toasts|toasting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:peanuts?|seeds?|corn|spices?)\b/i },
  { preset: 'pro-soft-slide', subject: 'plates', subjects: ['plate', 'plates', 'cup', 'cups', 'dish', 'dishes', 'bowl', 'bowls', 'towel', 'cloth'], pattern: /\b(dried|dries|drying|wiped|wipes|wiping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:plates?|cups?|dishes|bowls?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'umbrella', subjects: ['umbrella', 'umbrellas'], pattern: /\b(closed|closes|closing|folded|folds|folding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?umbrellas?\b(?!\s+of\b)/i },
  { preset: 'pro-water-flow', subject: 'rainwater', subjects: ['rainwater', 'water', 'bucket', 'buckets'], pattern: /\b(collected|collects|collecting|gathered|gathers|gathering)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:rainwater|water)\b[^.]*\b(?:buckets?|drums?|tanks?|pots?|roof|rain)\b/i },
  { preset: 'pro-balance-shift', subject: 'rice', subjects: ['rice', 'grain', 'flour', 'vegetable', 'vegetables', 'fish', 'onion', 'onions', 'potato', 'potatoes', 'scales', 'scale'], pattern: /\b(weighed|weighs|weighing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:rice|grain|flour|vegetables?|fish|onions?|potatoes?|mangoes|bananas?)\b/i },
  { preset: 'pro-sand-drop', subject: 'flour', subjects: ['flour', 'rice', 'sugar', 'grain', 'cup', 'cups', 'bowl', 'bowls'], pattern: /\b(measured|measures|measuring)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:flour|rice|sugar|grain)\b/i },
  { preset: 'pro-sand-drop', subject: 'rice', subjects: ['rice', 'grain', 'flour', 'sand', 'seed', 'seeds', 'sack', 'sacks', 'bag', 'bags'], pattern: /\b(poured|pours|pouring|emptied|empties|emptying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:rice|grain|flour|sand|seeds?)\b[^.]*\b(?:sacks?|bags?|bowls?|bins?|jars?|containers?)\b/i },
  { preset: 'pro-wood-creak', subject: 'sack', subjects: ['sack', 'sacks', 'bag', 'bags', 'rope'], pattern: /\b(tied|ties|tying)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:sacks?|bags?)\b/i },
  { preset: 'pro-crowd-cheer', subject: 'music', subjects: ['music', 'song', 'songs', 'beat', 'rhythm', 'hands'], pattern: /\b(clapped|claps|clapping)\s+(?:along\s+)?(?:to|with)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:music|songs?|beat|rhythm)\b/i },
  { preset: 'pro-cardboard-hit', subject: 'box', subjects: ['box', 'boxes', 'crate', 'crates', 'sack', 'sacks'], pattern: /\b(lifted|lifts|lifting|heaved|heaves|heaving|hoisted|hoists|hoisting)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:box|boxes|crates?)\b/i },
  // More everyday tellings stayed silent (probe 2026-12-25,
  // ~190 everyday lines: flipped the chapati, warmed the bread
  // on the tawa, shelled the peas, minced the garlic, drained
  // the rice, covered the pot with the lid, cleaned the stove,
  // washed the curtains, shook the dust from the carpet,
  // filled the bird bath, reversed the car, boarded the bus,
  // got off the train, carried the suitcase up the stairs,
  // pushed the pram, gave the change, wrote the address,
  // filled the form, plugged in the television, set and
  // cleared the table, washed the glasses, arranged the cups,
  // cracked the walnut, broke the coconut, fanned the fire,
  // blew on the embers, lowered the rope into the well, beat
  // the clothes on the stone, spread the clothes, washed the
  // temple floor, tied the cow to the post, loaded the grain,
  // unloaded and laid the bricks, plastered the wall, erased
  // the writing, drew and coloured the picture — all silent,
  // while credible own-made presets existed and near tellings
  // sounded: flipped omelette, chopped garlic, lifted lid,
  // washed socks, shook rug, filled bottle, drove car, climbed
  // stairs, pushed cart, counted change, signed form, plugged
  // laptop, set plates, dried glasses, stacked plates, cracked
  // coconut, lit bonfire, lowered bucket, spread bedsheet,
  // scrubbed tiles, tied boat, loaded sacks, stacked bricks,
  // painted wall, erased pencil mark, drew a line). Object
  // lists are the guards: flipping through channels, warming
  // her hands, shelling out money, mincing words, draining her
  // energy, covering the story, cleaning up his act, washing
  // her hands of it, shaking her head, filling the silence,
  // reversing a decision, boarding up windows, carrying the
  // team, pushing her luck, giving a change of heart, writing
  // the story, filling the silence, plugging the leak, setting
  // the table of contents, clearing the table of debts,
  // arranging a meeting, cracking a joke, breaking her heart,
  // fanning the flames of protest, lowering her voice,
  // spreading rumours, tying the knot, loading a question,
  // laying the blame, plastering a smile, erasing a record and
  // drawing a conclusion earn none of these. Crushed ice,
  // wrapped or tied parcel, mixed cement and folded laundry
  // stay silent by earlier design, as do hens clucking,
  // pigeons cooing, crow cawing, donkey braying, elephant
  // trumpeting, conch, flute/harmonium/guitar, whistled tune,
  // children singing, milked cow, ploughed field, sowed seeds,
  // harvested/threshed/winnowed paddy, dug soil, sanded chair,
  // sawed plank, screwed hinge, tightened bolt, measured board
  // with a tape, sharpened knife/pencil, clicked mouse,
  // brushed teeth by hand, shaved by hand, combed hair, tied
  // shoelaces, buttoned shirt, threaded needle, embroidered,
  // wove mat, braided hair, grated coconut, peeled potatoes,
  // squeezed lemon, sealed/posted letter, opened/closed door,
  // gate, window or fridge, hung wet clothes or towel, sorted
  // fish and collected eggs — no credible preset yet.
  { preset: 'pro-oil-sizzle', subject: 'chapati', subjects: ['chapati', 'chapatis', 'roti', 'rotis', 'paratha', 'parathas', 'bread', 'tawa', 'pan'], pattern: /\b(flipped|flips|flipping|turned|turns|turning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:chapatis?|rotis?|parathas?)\b|\b(warmed|warms|warming|heated|heats|heating|toasted|toasts|toasting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bread|chapatis?|rotis?)\b[^.]*\b(?:tawa|pan|griddle|stove)\b/i },
  { preset: 'pro-sand-drop', subject: 'peas', subjects: ['pea', 'peas', 'bean', 'beans', 'peanut', 'peanuts', 'bowl', 'bowls'], pattern: /\b(shelled|shells|shelling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:peas|beans|groundnuts?|peanuts?)\b/i },
  { preset: 'pro-wood-knock', subject: 'garlic', subjects: ['garlic', 'ginger', 'onion', 'onions', 'knife', 'board'], pattern: /\b(minced|minces|mincing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:garlic|ginger|onions?|meat|chicken)\b/i },
  { preset: 'pro-water-flow', subject: 'rice', subjects: ['rice', 'pasta', 'noodle', 'noodles', 'vegetable', 'vegetables', 'colander', 'sink'], pattern: /\b(drained|drains|draining)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:rice|pasta|noodles|vegetables?|dal|lentils?)\b/i },
  { preset: 'pro-metal-clatter', subject: 'lid', subjects: ['lid', 'lids', 'pot', 'pots', 'pan', 'pans'], pattern: /\b(covered|covers|covering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:pots?|pans?)\s+with\s+(?:the\s+|a\s+)?lids?\b|\b(put|puts|putting|placed|places|placing)\s+(?:the\s+|a\s+|her\s+|his\s+)?lids?\s+on\s+(?:the\s+|a\s+)?(?:pots?|pans?)\b/i },
  { preset: 'pro-soft-slide', subject: 'stove', subjects: ['stove', 'stoves', 'oven', 'ovens', 'hob', 'hobs', 'cloth'], pattern: /\b(cleaned|cleans|cleaning|scrubbed|scrubs|scrubbing|wiped|wipes|wiping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:stoves?|ovens?|hobs?)\b/i },
  { preset: 'pro-water-flow', subject: 'curtains', subjects: ['curtain', 'curtains', 'blanket', 'blankets', 'sheet', 'sheets', 'quilt', 'quilts', 'tub'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:curtains?|blankets?|bedsheets?|sheets?|quilts?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'carpet', subjects: ['carpet', 'carpets', 'rug', 'rugs', 'mat', 'mats', 'dust'], pattern: /\b(shook|shakes|shaking)\s+(?:the\s+)?(?:dust\s+from\s+(?:the\s+)?)?(?:carpets?|rugs?|mats?)\b/i },
  { preset: 'pro-water-flow', subject: 'bird bath', subjects: ['bath', 'baths', 'bird', 'birds', 'water', 'bucket', 'buckets'], pattern: /\b(filled|fills|filling)\s+(?:the\s+|a\s+|her\s+|his\s+)?bird\s?baths?\b/i },
  { preset: 'pro-car-pass', subject: 'car', subjects: ['car', 'cars', 'truck', 'trucks', 'van', 'vans', 'lorry', 'lorries'], pattern: /\b(reversed|reverses|reversing|backed|backs|backing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cars?|trucks?|vans?|lorries|lorry)\b/i },
  { preset: 'pro-footsteps', subject: 'bus', subjects: ['bus', 'buses', 'train', 'trains', 'ferry', 'ferries', 'boat', 'boats', 'plane', 'planes', 'steps'], pattern: /\b(boarded|boards|boarding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bus|buses|trains?|ferries|ferry|boats?|planes?)\b|\b(got|gets|getting|stepped|steps|stepping)\s+off\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:bus|buses|trains?|ferries|ferry|boats?|planes?)\b/i },
  { preset: 'pro-footsteps', subject: 'suitcase', subjects: ['suitcase', 'suitcases', 'bag', 'bags', 'box', 'boxes', 'crate', 'crates', 'stairs', 'steps'], pattern: /\b(carried|carries|carrying|hauled|hauls|hauling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:suitcases?|bags?|box|boxes|crates?)\s+(?:up|down)\s+(?:the\s+|a\s+)?(?:stairs|steps|staircase)\b/i },
  { preset: 'pro-wood-creak', subject: 'pram', subjects: ['pram', 'prams', 'stroller', 'strollers', 'trolley', 'trolleys', 'wheelchair', 'wheelchairs', 'wheels'], pattern: /\b(pushed|pushes|pushing|pulled|pulls|pulling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:prams?|strollers?|trolleys?|wheelchairs?)\b/i },
  { preset: 'pro-coin-drop', subject: 'change', subjects: ['change', 'coin', 'coins', 'counter', 'till'], pattern: /\b(gave|gives|giving|handed|hands|handing|returned|returns|returning)\s+(?:the\s+|her\s+|his\s+|their\s+)?change\s+(?:to|back)\b/i },
  { preset: 'pro-pen-stroke', subject: 'address', subjects: ['address', 'addresses', 'name', 'names', 'letter', 'letters', 'note', 'notes', 'form', 'forms', 'envelope', 'envelopes', 'pen'], pattern: /\b(wrote|writes|writing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:address|name|letters?|notes?|list)\b|\b(filled|fills|filling)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:forms?|applications?)\b/i },
  { preset: 'pro-ui-toggle', subject: 'television', subjects: ['television', 'televisions', 'tv', 'radio', 'radios', 'fridge', 'fridges', 'plug'], pattern: /\b(plugged|plugs|plugging)\s+(?:in\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:televisions?|tv|radios?|fridges?|refrigerators?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'table', subjects: ['table', 'tables', 'plate', 'plates', 'cup', 'cups', 'dish', 'dishes'], pattern: /\b(set|sets|setting|cleared|clears|clearing)\s+(?:the\s+|a\s+|her\s+|his\s+)?tables?\b(?!\s+of\b)/i },
  { preset: 'pro-water-flow', subject: 'glasses', subjects: ['glass', 'glasses', 'cup', 'cups', 'mug', 'mugs', 'dish', 'dishes', 'sink'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:glasses|cups?|mugs?|dishes)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'cups', subjects: ['cup', 'cups', 'plate', 'plates', 'bowl', 'bowls', 'glass', 'glasses', 'shelf', 'shelves'], pattern: /\b(arranged|arranges|arranging|stacked|stacks|stacking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cups?|plates?|bowls?|glasses)\b/i },
  { preset: 'pro-wood-knock', subject: 'walnut', subjects: ['walnut', 'walnuts', 'nut', 'nuts', 'coconut', 'coconuts', 'stone', 'stones'], pattern: /\b(cracked|cracks|cracking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:walnuts?|nuts?|coconuts?|almonds?)\b|\b(broke|breaks|breaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?coconuts?\b/i },
  { preset: 'pro-fire-crackle', subject: 'fire', subjects: ['fire', 'fires', 'ember', 'embers', 'fan', 'fans', 'hearth'], pattern: /\b(fanned|fans|fanning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fire|embers)\b|\b(blew|blows|blowing)\s+on\s+(?:the\s+|a\s+)?embers\b/i },
  { preset: 'pro-wood-creak', subject: 'rope', subjects: ['rope', 'ropes', 'well', 'wells', 'bucket', 'buckets'], pattern: /\b(lowered|lowers|lowering)\s+(?:the\s+|a\s+|her\s+|his\s+)?ropes?\b[^.]*\b(?:well|water|boat|river|pond)\b/i },
  { preset: 'pro-water-splash', subject: 'clothes', subjects: ['clothes', 'stone', 'stones', 'rock', 'rocks', 'pond', 'river'], pattern: /\b(beat|beats|beating|thrashed|thrashes|thrashing)\s+(?:the\s+|a\s+|her\s+|his\s+)?clothes\b[^.]*\b(?:stone|rock|pond|river)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'clothes', subjects: ['clothes', 'sari', 'saris', 'blanket', 'blankets', 'sheet', 'sheets', 'grass'], pattern: /\b(spread|spreads|spreading)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:clothes|saris?|blankets?|sheets?)\b/i },
  { preset: 'pro-mop-slosh', subject: 'floor', subjects: ['floor', 'floors', 'tile', 'tiles', 'step', 'steps', 'mop', 'bucket', 'buckets'], pattern: /\b(washed|washes|washing|scrubbed|scrubs|scrubbing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:floors?|tiles|steps)\b/i },
  { preset: 'pro-wood-creak', subject: 'cow', subjects: ['cow', 'cows', 'goat', 'goats', 'buffalo', 'buffaloes', 'horse', 'horses', 'post', 'posts', 'rope'], pattern: /\b(tied|ties|tying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cows?|goats?|buffalo|buffaloes|horses?|donkeys?|ox|oxen)\s+to\b/i },
  { preset: 'pro-cardboard-hit', subject: 'grain', subjects: ['grain', 'rice', 'wheat', 'paddy', 'cart', 'carts', 'truck', 'trucks', 'sack', 'sacks'], pattern: /\b(loaded|loads|loading)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:grain|rice|wheat|paddy)\s+(?:onto|into|on)\b/i },
  { preset: 'pro-stone-hit', subject: 'bricks', subjects: ['brick', 'bricks', 'wall', 'walls', 'truck', 'trucks'], pattern: /\b(unloaded|unloads|unloading|laid|lays|laying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?bricks?\b/i },
  { preset: 'pro-soft-slide', subject: 'wall', subjects: ['wall', 'walls', 'house', 'houses', 'cement', 'trowel'], pattern: /\b(plastered|plasters|plastering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:walls?|houses?)\b/i },
  { preset: 'pro-marker-swipe', subject: 'writing', subjects: ['writing', 'board', 'boards', 'blackboard', 'blackboards', 'whiteboard', 'whiteboards', 'eraser', 'duster'], pattern: /\b(erased|erases|erasing|wiped|wipes|wiping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:writing|blackboards?|whiteboards?|boards?)\b/i },
  { preset: 'pro-pen-stroke', subject: 'picture', subjects: ['picture', 'pictures', 'sketch', 'sketches', 'drawing', 'drawings', 'portrait', 'portraits', 'notebook', 'notebooks', 'pencil', 'crayon', 'crayons'], pattern: /\b(drew|draws|drawing|sketched|sketches|sketching|coloured|colours|colouring|colored|colors|coloring)\s+(?:the\s+|a\s+|an\s+|her\s+|his\s+)?(?:\w+\s+)?(?:pictures?|sketches|drawings?|portraits?|diagrams?)\b/i },
  // Another everyday probe (2026-12-25, 132 lines) found the
  // same class again: rinsed spinach, boiled potatoes,
  // reheated rice in the pan, ground masala and pounded
  // chillies in the mortar, mashed potatoes, folded and
  // kneaded dough, rolled paratha, ironed kurta, hung the
  // mosquito net, aired quilts, harvested brinjals, plucked
  // marigolds, cleaned the ceiling fan, dusted ceiling
  // corners, whitewashed the wall, pasted a poster, pinned a
  // notice, arranged books, stacked newspapers, handed the
  // ticket, opened the padlock, jingled bangles, closed the
  // suitcase, untied rope and boat, tied the goat under the
  // tree, pumped the bicycle tyre, the water pump rattling,
  // the generator rumbling, stamped the ticket, carried
  // bricks and delivered parcels were silent while credible
  // own-made presets existed and near tellings sounded.
  // Object lists are the guards: rinsing worries, boiling
  // with anger, reheating arguments, grinding teeth,
  // pounding a fist, mashing words, folding arms, kneading
  // shoulders, rolling eyes, ironing out a problem, hanging
  // hopes, airing grievances, harvesting praise, plucking
  // courage, cleaning up an act, dusting off skills,
  // whitewashing a scandal, pasting a smile, pinning hopes,
  // arranging a meeting, stacking odds, handing in a
  // resignation, opening a heart, jingling nerves, closing a
  // chapter, untying or tying the knot, pumping a fist, a
  // pump or generator of ideas, stamping authority, carrying
  // the team and delivering a speech earn none of these.
  // Folded laundry, grated coconut, peeled potatoes,
  // squeezed lemon, collected eggs, milked cow, dug soil,
  // sanded chair, sawed plank, screwed hinge, buttoned
  // shirt, threaded needle, hung wet clothes, taped parcel
  // and mixed cement stay silent by earlier design.
  { preset: 'pro-water-flow', subject: 'spinach', subjects: ['spinach', 'greens', 'lettuce', 'cabbage', 'cauliflower', 'brinjal', 'okra', 'doormat', 'doormats', 'mat', 'mats', 'basin', 'sink'], pattern: /\b(rinsed|rinses|rinsing|washed|washes|washing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:spinach|greens|lettuce|cabbages?|cauliflowers?|brinjals?|okra|doormats?|mats?)\b/i },
  { preset: 'pro-water-boil', subject: 'potatoes', subjects: ['potato', 'potatoes', 'vegetable', 'vegetables', 'pasta', 'noodle', 'noodles', 'dumpling', 'dumplings', 'chickpea', 'chickpeas', 'bean', 'beans', 'lentil', 'lentils', 'pot', 'pots'], pattern: /\b(boiled|boils|boiling|simmered|simmers|simmering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:potatoes?|vegetables?|pasta|noodles|dumplings?|chickpeas?|beans?|lentils?)\b/i },
  { preset: 'pro-oil-sizzle', subject: 'rice', subjects: ['rice', 'curry', 'dal', 'vegetable', 'vegetables', 'food', 'pan', 'pans', 'tawa', 'skillet'], pattern: /\b(reheated|reheats|reheating|warmed|warms|warming)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:rice|curry|dal|vegetables?|food)\b[^.]*\b(?:pan|tawa|skillet|stove)\b/i },
  { preset: 'pro-gristmill', subject: 'masala', subjects: ['masala', 'chilli', 'chillies', 'garlic', 'ginger', 'mortar', 'grinder', 'stone'], pattern: /\b(ground|grinds|grinding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:masala|chillies?|garlic|ginger)\b[^.]*\b(?:mortar|grinder|stone)\b/i },
  { preset: 'pro-wood-knock', subject: 'chillies', subjects: ['chilli', 'chillies', 'masala', 'nut', 'nuts', 'peanut', 'peanuts', 'mortar'], pattern: /\b(pounded|pounds|pounding|crushed|crushes|crushing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:chillies?|masala|nuts?|peanuts?)\b[^.]*\bmortar\b/i },
  { preset: 'pro-ceramic-clink', subject: 'potatoes', subjects: ['potato', 'potatoes', 'banana', 'bananas', 'avocado', 'avocados', 'fork', 'masher', 'bowl', 'bowls'], pattern: /\b(mashed|mashes|mashing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:potatoes?|bananas?|avocados?)\b[^.]*\b(?:fork|masher|bowl)\b/i },
  { preset: 'pro-soft-slide', subject: 'dough', subjects: ['dough', 'atta', 'flour', 'paratha', 'parathas', 'puri', 'puris', 'board', 'slab'], pattern: /\b(folded|folds|folding|kneaded|kneads|kneading)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:dough|atta)\b|\b(rolled|rolls|rolling)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:parathas?|puris?|pooris?|luchis?)\b/i },
  { preset: 'pro-steam-iron', subject: 'kurta', subjects: ['kurta', 'kurtas', 'sari', 'saris', 'blouse', 'blouses', 'uniform', 'uniforms', 'scarf', 'scarves', 'handkerchief', 'handkerchiefs', 'iron', 'board'], pattern: /\b(ironed|irons|ironing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:kurtas?|saris?|blouses?|uniforms?|scarfs?|scarves|handkerchiefs?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'mosquito net', subjects: ['net', 'nets', 'quilt', 'quilts', 'blanket', 'blankets', 'mattress', 'mattresses', 'pillow', 'pillows', 'brinjal', 'brinjals', 'tomato', 'tomatoes', 'chilli', 'chillies', 'flower', 'flowers', 'marigold', 'marigolds'], pattern: /\b(hung|hangs|hanging)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?mosquito\s+nets?\b|\b(aired|airs|airing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:quilts?|blankets?|mattresses|pillows?)\b|\b(harvested|harvests|harvesting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:brinjals?|tomatoes?|chillies?|beans?|okra|gourds?)\b|\b(plucked|plucks|plucking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:marigolds?|flowers?|leaves)\b/i },
  { preset: 'pro-soft-slide', subject: 'ceiling fan', subjects: ['fan', 'fans', 'ceiling', 'corner', 'corners', 'wall', 'walls', 'poster', 'posters', 'notice', 'notices', 'chart', 'charts', 'board', 'cloth'], pattern: /\b(cleaned|cleans|cleaning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+){0,2}?ceiling\s+fans?\b|\b(dusted|dusts|dusting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?ceiling(?:\s+corners?)?\b|\b(whitewashed|whitewashes|whitewashing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:courtyard\s+)?(?:walls?|houses?)\b|\b(pasted|pastes|pasting|pinned|pins|pinning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:posters?|notices?|charts?|labels?|photos?)\b[^.]*\b(?:wall|board)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'books', subjects: ['book', 'books', 'newspaper', 'newspapers', 'magazine', 'magazines', 'file', 'files', 'paper', 'papers', 'ticket', 'tickets', 'pass', 'passes', 'receipt', 'receipts', 'shelf', 'shelves'], pattern: /\b(arranged|arranges|arranging|stacked|stacks|stacking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:books?|newspapers?|magazines?|files?|papers?)\b|\b(handed|hands|handing|gave|gives|giving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tickets?|passes|receipts?)\s+to\b/i },
  { preset: 'pro-keys-jingle', subject: 'padlock', subjects: ['padlock', 'padlocks', 'lock', 'locks', 'key', 'keys', 'bangle', 'bangles', 'bracelet', 'bracelets', 'anklet', 'anklets'], pattern: /\b(opened|opens|opening|unlocked|unlocks|unlocking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:padlocks?|locks?)\b[^.]*\bkeys?\b|\b(jingled|jingles|jingling|jangled|jangles|jangling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bangles?|bracelets?|anklets?)\b/i },
  { preset: 'pro-metal-clatter', subject: 'suitcase', subjects: ['suitcase', 'suitcases', 'trunk', 'trunks', 'chest', 'chests', 'latch', 'latches'], pattern: /\b(closed|closes|closing|latched|latches|latching)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:suitcases?|trunks?|chests?)\b(?!\s+of\b)/i },
  { preset: 'pro-wood-creak', subject: 'rope', subjects: ['rope', 'ropes', 'boat', 'boats', 'goat', 'goats', 'cow', 'cows', 'post', 'posts', 'tree', 'trees'], pattern: /\b(untied|unties|untying|unfastened|unfastens|unfastening)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:ropes?|boats?|goats?|cows?)\b|\b(tied|ties|tying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:goats?|cows?|buffalo|buffaloes|horses?|donkeys?)\s+(?:under|at|by|beside)\b/i },
  { preset: 'pro-soft-slide', subject: 'hose', subjects: ['hose', 'hoses', 'rope', 'ropes', 'cable', 'cables', 'thread', 'yarn', 'wool', 'spool', 'spools', 'bobbin', 'bobbins'], pattern: /\b(coiled|coils|coiling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:hoses?|ropes?|cables?)\b|\b(wound|winds|winding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:thread|yarn|wool)\b[^.]*\b(?:spools?|bobbins?|balls?)\b/i },
  { preset: 'pro-pump', subject: 'tyre', subjects: ['tyre', 'tyres', 'tire', 'tires', 'ball', 'balls', 'bicycle', 'bicycles', 'pump', 'pumps'], pattern: /\b(pumped|pumps|pumping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bicycle\s+|bike\s+)?(?:tyres?|tires?|balls?)\b|\bwater\s+pumps?\s+(?:\w+ly\s+)?(rattled|rattles|rattling|clanked|clanks|knocked|knocks)\b/i },
  { preset: 'pro-generator', subject: 'generator', subjects: ['generator', 'generators'], pattern: /\bgenerators?\s+(?:\w+ly\s+)?(rumbled|rumbles|rumbling|rattled|rattles|rattling|thumped|thumps|thumping)\b/i },
  { preset: 'pro-stamp', subject: 'ticket', subjects: ['ticket', 'tickets', 'passport', 'passports', 'form', 'forms', 'document', 'documents', 'receipt', 'receipts', 'letter', 'letters', 'counter'], pattern: /\b(stamped|stamps|stamping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tickets?|passports?|forms?|documents?|receipts?|letters?)\b/i },
  { preset: 'pro-stone-hit', subject: 'bricks', subjects: ['brick', 'bricks', 'stone', 'stones', 'block', 'blocks', 'mason', 'wall', 'walls'], pattern: /\b(carried|carries|carrying|hauled|hauls|hauling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bricks?|stones?|blocks?)\s+(?:to|into|onto|up|down)\b/i },
  { preset: 'pro-cardboard-hit', subject: 'parcels', subjects: ['parcel', 'parcels', 'package', 'packages', 'box', 'boxes', 'shop', 'shops'], pattern: /\b(delivered|delivers|delivering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:parcels?|packages?|boxes)\s+to\b/i },
  // A wider everyday probe (2026-12-25, 200 lines) found the
  // same class again: fried luchi, roasted chicken, grilled
  // fish, heated milk, warmed soup, sifted atta, sieved
  // flour, ground coconut, shelled prawns, cleaned fish,
  // snapped beans, dusted furniture, scrubbed bathroom,
  // cleaned toilet, changed bulb, hung painting, moved sofa,
  // pushed table, changed bedsheets, aired mattress (the
  // singular the quilts rule missed), shook pillow, fluffed
  // cushions, planted marigolds, filed documents, sorted
  // files, pressed buzzer, dialled number, alighted from the
  // bus, descended stairs, started car, reversed and braked
  // scooter, weighed tomatoes, loaded rickshaw, unloaded
  // cart, tied buffalo, bathed buffalo, washed cow, swept
  // cowshed, spread and stacked hay, strained whey, roof
  // leaked, bucket overflowed, onions sizzled, opened jar,
  // locked cupboard, opened drawer, inserted key, counted
  // and folded notes were silent while credible own-made
  // presets existed and near tellings sounded. Object lists
  // are the guards: frying nerves, roasting critics, grilling
  // a witness, heating an argument, warming hands, sifting
  // evidence, grinding teeth, shelling out money, cleaning
  // up an act, snapping at children, dusting off skills,
  // scrubbing a record, changing the subject, hanging hopes,
  // moving an audience, pushing luck, changing a mind, airing
  // grievances, shaking a head, planting an idea, filing a
  // complaint, sorting thoughts, pressing a point, dialling
  // down anger, descending into chaos, starting an argument,
  // reversing a decision, weighing words, loading a question,
  // unloading worries, tying the knot, bathing in light,
  // washing hands of it, spreading rumours, stacking odds,
  // straining relations, opening a heart, locking horns,
  // opening a chapter, inserting an opinion, counting days
  // and folding arms earn none of these. Grated coconut,
  // peeled potatoes, squeezed lemon, collected eggs, milked
  // goat, sowed seeds, braided or combed hair, brushed teeth
  // by hand, sharpened pencil, hens clucking, pigeons cooing,
  // crow cawing, donkey braying, opened door, folded laundry,
  // mixed cement and hung wet clothes stay silent by earlier
  // design — no credible preset yet.
  { preset: 'pro-oil-sizzle', subject: 'luchi', subjects: ['luchi', 'luchis', 'puri', 'puris', 'chicken', 'fish', 'pan', 'tawa', 'oil'], pattern: /\b(fried|fries|frying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:luchis?|puris?|pooris?|pakoras?)\b|\b(roasted|roasts|roasting|grilled|grills|grilling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:chickens?|fish|prawns?|kebabs?)\b/i },
  { preset: 'pro-water-boil', subject: 'milk', subjects: ['milk', 'soup', 'water', 'tea', 'curry', 'dal', 'pot', 'pots', 'pan', 'pans'], pattern: /\b(heated|heats|heating|warmed|warms|warming)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:milk|soup|water|tea|curry|dal)\b/i },
  { preset: 'pro-sand-drop', subject: 'atta', subjects: ['atta', 'flour', 'rice', 'sieve', 'sieves', 'bowl', 'bowls'], pattern: /\b(sifted|sifts|sifting|sieved|sieves|sieving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:atta|flour|rice)\b/i },
  { preset: 'pro-gristmill', subject: 'coconut', subjects: ['coconut', 'coconuts', 'grinder', 'mixer'], pattern: /\b(ground|grinds|grinding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?coconuts?\b/i },
  { preset: 'pro-sand-drop', subject: 'prawns', subjects: ['prawn', 'prawns', 'shrimp', 'shrimps', 'bowl', 'bowls'], pattern: /\b(shelled|shells|shelling|deveined|deveins|deveining)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:prawns?|shrimps?)\b/i },
  { preset: 'pro-water-flow', subject: 'fish', subjects: ['fish', 'prawn', 'prawns', 'sink', 'basin', 'tap'], pattern: /\b(cleaned|cleans|cleaning|scaled|scales|scaling|gutted|guts|gutting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fish|prawns?)\b/i },
  { preset: 'pro-branch-snap', subject: 'beans', subjects: ['bean', 'beans', 'pea', 'peas', 'pod', 'pods'], pattern: /\b(snapped|snaps|snapping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:beans?|peas|pods?)\b/i },
  { preset: 'pro-soft-slide', subject: 'furniture', subjects: ['furniture', 'table', 'tables', 'chair', 'chairs', 'shelf', 'shelves', 'cloth'], pattern: /\b(dusted|dusts|dusting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?furniture\b/i },
  { preset: 'pro-mop-slosh', subject: 'bathroom', subjects: ['bathroom', 'bathrooms', 'toilet', 'toilets', 'sink', 'sinks', 'bucket', 'buckets', 'brush'], pattern: /\b(scrubbed|scrubs|scrubbing|cleaned|cleans|cleaning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bathrooms?|toilets?|sinks?)\b/i },
  { preset: 'pro-ui-toggle', subject: 'bulb', subjects: ['bulb', 'bulbs', 'lamp', 'lamps', 'light', 'lights'], pattern: /\b(changed|changes|changing|replaced|replaces|replacing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bulbs?|lamps?)\b/i },
  { preset: 'pro-wood-knock', subject: 'painting', subjects: ['painting', 'paintings', 'picture', 'pictures', 'clock', 'clocks', 'frame', 'frames', 'wall', 'walls'], pattern: /\b(hung|hangs|hanging)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:paintings?|pictures?|clocks?|frames?)\b/i },
  { preset: 'pro-wood-creak', subject: 'sofa', subjects: ['sofa', 'sofas', 'table', 'tables', 'desk', 'desks', 'wardrobe', 'wardrobes', 'floor'], pattern: /\b(moved|moves|moving|pushed|pushes|pushing|dragged|drags|dragging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:sofas?|tables?|desks?|wardrobes?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'bedsheets', subjects: ['bedsheet', 'bedsheets', 'sheet', 'sheets', 'mattress', 'mattresses', 'pillow', 'pillows', 'cushion', 'cushions', 'bed', 'beds'], pattern: /\b(changed|changes|changing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bedsheets?|sheets?)\b|\b(aired|airs|airing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:mattress|mattresses)\b|\b(shook|shakes|shaking|fluffed|fluffs|fluffing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:pillows?|cushions?)\b/i },
  { preset: 'pro-sand-drop', subject: 'marigolds', subjects: ['marigold', 'marigolds', 'seedling', 'seedlings', 'sapling', 'saplings', 'flower', 'flowers', 'garden', 'soil'], pattern: /\b(planted|plants|planting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:marigolds?|seedlings?|saplings?|flowers?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'documents', subjects: ['document', 'documents', 'file', 'files', 'folder', 'folders', 'cabinet', 'cabinets'], pattern: /\b(filed|files|filing|sorted|sorts|sorting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:documents?|files?|folders?)\b/i },
  { preset: 'pro-phone-buzz', subject: 'buzzer', subjects: ['buzzer', 'buzzers', 'intercom', 'intercoms'], pattern: /\b(pressed|presses|pressing|rang|rings|ringing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:buzzers?|intercoms?)\b/i },
  { preset: 'pro-ui-toggle', subject: 'number', subjects: ['number', 'numbers', 'phone', 'phones', 'keypad', 'keypads'], pattern: /\b(dialled|dialed|dials|dialing|dialling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:numbers?|phones?)\b/i },
  { preset: 'pro-footsteps', subject: 'bus', subjects: ['bus', 'buses', 'train', 'trains', 'ferry', 'ferries', 'stairs', 'steps', 'staircase'], pattern: /\b(alighted|alights|alighting)\s+from\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:bus|buses|trains?|ferries|ferry)\b|\b(descended|descends|descending|ascended|ascends|ascending)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:stairs|steps|staircase)\b/i },
  { preset: 'pro-motor-start', subject: 'car', subjects: ['car', 'cars', 'scooter', 'scooters', 'motorcycle', 'motorcycles', 'engine', 'engines'], pattern: /\b(started|starts|starting|revved|revs|revving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cars?|scooters?|motorcycles?|motorbikes?)\b/i },
  { preset: 'pro-car-pass', subject: 'scooter', subjects: ['scooter', 'scooters', 'motorcycle', 'motorcycles', 'motorbike', 'motorbikes'], pattern: /\b(reversed|reverses|reversing|backed|backs|backing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:scooters?|motorcycles?|motorbikes?)\b/i },
  { preset: 'pro-brake-squeal', subject: 'scooter', subjects: ['scooter', 'scooters', 'bicycle', 'bicycles', 'bike', 'bikes', 'brake', 'brakes'], pattern: /\b(braked|brakes|braking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:scooters?|bicycles?|bikes?|motorcycles?)\b/i },
  { preset: 'pro-balance-shift', subject: 'tomatoes', subjects: ['tomato', 'tomatoes', 'vegetable', 'vegetables', 'potato', 'potatoes', 'onion', 'onions', 'scale', 'scales', 'balance'], pattern: /\b(weighed|weighs|weighing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tomatoes?|vegetables?|potatoes?|onions?)\b/i },
  { preset: 'pro-cardboard-hit', subject: 'rickshaw', subjects: ['rickshaw', 'rickshaws', 'cart', 'carts', 'van', 'vans', 'sack', 'sacks', 'crate', 'crates'], pattern: /\b(loaded|loads|loading|unloaded|unloads|unloading)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:rickshaws?|carts?|vans?)\b/i },
  { preset: 'pro-wood-creak', subject: 'buffalo', subjects: ['buffalo', 'buffaloes', 'cow', 'cows', 'goat', 'goats', 'rope', 'post', 'posts'], pattern: /\b(tied|ties|tying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:buffalo|buffaloes|cows?|goats?)\b(?!\s+knot\b)/i },
  { preset: 'pro-water-splash', subject: 'buffalo', subjects: ['buffalo', 'buffaloes', 'cow', 'cows', 'pond', 'river', 'bucket', 'buckets'], pattern: /\b(bathed|bathes|bathing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:buffalo|buffaloes|cows?|goats?)\b/i },
  { preset: 'pro-water-flow', subject: 'cow', subjects: ['cow', 'cows', 'buffalo', 'buffaloes', 'goat', 'goats', 'bucket', 'buckets', 'hose'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cows?|buffalo|buffaloes|goats?)\b/i },
  { preset: 'pro-broom-sweep', subject: 'cowshed', subjects: ['cowshed', 'cowsheds', 'shed', 'sheds', 'stable', 'stables', 'yard', 'broom'], pattern: /\b(swept|sweeps|sweeping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cowsheds?|sheds?|stables?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'hay', subjects: ['hay', 'straw', 'fodder', 'grass', 'barn', 'field'], pattern: /\b(spread|spreads|spreading|stacked|stacks|stacking|bundled|bundles|bundling)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:hay|straw|fodder)\b/i },
  { preset: 'pro-water-flow', subject: 'whey', subjects: ['whey', 'curd', 'milk', 'cloth', 'sieve', 'bowl', 'bowls'], pattern: /\b(strained|strains|straining|skimmed|skims|skimming)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:whey|curd|milk)\b/i },
  { preset: 'pro-water-drop', subject: 'roof', subjects: ['roof', 'roofs', 'ceiling', 'ceilings', 'pipe', 'pipes'], pattern: /\b(?:roofs?|ceilings?)\s+(?:\w+ly\s+)?(leaked|leaks|leaking|dripped|drips|dripping)\b/i },
  { preset: 'pro-water-flow', subject: 'bucket', subjects: ['bucket', 'buckets', 'sink', 'sinks', 'tank', 'tanks', 'pot', 'pots'], pattern: /\b(?:buckets?|sinks?|tanks?|pots?)\s+(?:\w+ly\s+)?(overflowed|overflows|overflowing)\b/i },
  { preset: 'pro-oil-sizzle', subject: 'onions', subjects: ['onion', 'onions', 'garlic', 'ginger', 'oil', 'mustard', 'seed', 'seeds', 'pan', 'pans'], pattern: /\b(?:onions?|garlic|ginger|oil|mustard\s+seeds?)\s+(?:\w+ly\s+)?(sizzled|sizzles|sizzling|spluttered|splutters|spluttering|spat|spits|spitting)\b/i },
  { preset: 'pro-metal-clatter', subject: 'jar', subjects: ['jar', 'jars', 'bottle', 'bottles', 'tin', 'tins', 'lid', 'lids'], pattern: /\b(opened|opens|opening|closed|closes|closing|sealed|seals|sealing|unscrewed|unscrews|unscrewing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:jars?|bottles?|tins?)\b/i },
  { preset: 'pro-keys-jingle', subject: 'cupboard', subjects: ['cupboard', 'cupboards', 'cabinet', 'cabinets', 'lock', 'locks', 'key', 'keys'], pattern: /\b(locked|locks|locking|unlocked|unlocks|unlocking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cupboards?|cabinets?)\b/i },
  { preset: 'pro-wood-creak', subject: 'drawer', subjects: ['drawer', 'drawers', 'desk', 'desks', 'cabinet', 'cabinets'], pattern: /\b(opened|opens|opening|shut|shuts|shutting|closed|closes|closing|pulled|pulls|pulling|pushed|pushes|pushing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?drawers?\b/i },
  { preset: 'pro-keys-jingle', subject: 'key', subjects: ['key', 'keys', 'lock', 'locks', 'pocket', 'pockets'], pattern: /\b(inserted|inserts|inserting|removed|removes|removing|dropped|drops|dropping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?keys?\b/i },
  { preset: 'pro-paper-shuffle', subject: 'notes', subjects: ['note', 'notes', 'banknote', 'banknotes', 'money', 'cash'], pattern: /\b(counted|counts|counting|folded|folds|folding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:notes?|banknotes?)\b/i },
  // A further everyday probe (2026-12-25, ~120 lines) found
  // the same class again: baked cake/bread in the oven,
  // simmered dal, plated rice, seasoned curry with salt,
  // defrosted fish in the sink, unclogged drain, cleaned
  // aquarium, rinsed/filled/emptied a (singular) glass,
  // washed dog, rearranged furniture, arranged chairs,
  // moved bench, lifted table, carried chair, raked gravel,
  // erased mistake, fertilised plants, cleaned cowshed,
  // tucked/received money, paid vendor, bagged groceries,
  // emailed report, answered phone, crossed road, slid
  // bolt, lifted latch, fastened seatbelt, buckled belt and
  // pounded rice in the mortar were silent while credible
  // own-made presets existed and near tellings sounded
  // (simmered soup, cleaned fish tank, filled glasses,
  // washed cow, stacked chairs, dragged bench, erased
  // pencil mark, swept cowshed, counted notes, gave change,
  // bolted door, pounded chillies). Object lists are the
  // guards: baking a plan, simmering tension, plating a
  // story, seasoning words, defrosting relations, unclogging
  // ideas, cleaning an act, rinsing worries, filling silence,
  // emptying pockets of secrets, washing hands of it,
  // rearranging thoughts, arranging a meeting, moving an
  // audience, lifting spirits, carrying a team, raking over
  // the past, erasing a record, fertilising ideas, cleaning
  // up an act, tucking in a child, receiving praise, paying
  // a compliment, bagging a prize, emailing worries,
  // answering a question, crossing a line, sliding into
  // debt, lifting a mood, fastening hopes, buckling under
  // pressure and pounding a fist earn none of these.
  // Established silence stays: grated carrot/coconut, peeled
  // onion/potatoes, squeezed orange/lemon, folded bedsheet/
  // laundry, buttoned coat, threaded sewing machine, mended
  // net, patched tube, dug holes/soil/flowerbed, collected
  // eggs, milked cow/goat, pedalled/rode bicycle, sprayed
  // roses, threshed/winnowed/husked paddy, milled flour,
  // crushed ice, opened/closed gate or door, hens clucking,
  // pigeons cooing, crow cawing and donkey braying — no
  // credible preset yet, or silent by earlier design.
  { preset: 'pro-oven-tick', subject: 'oven', subjects: ['oven', 'ovens', 'cake', 'cakes', 'bread', 'loaf', 'loaves'], pattern: /\b(baked|bakes|baking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cakes?|bread|loaves?|biscuits?|cookies?|pies?)\b[^.]*\bovens?\b/i },
  { preset: 'pro-water-boil', subject: 'dal', subjects: ['dal', 'curry', 'soup', 'stew', 'rice', 'pot', 'pots', 'stove'], pattern: /\b(simmered|simmers|simmering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:dal|curry|soup|stew|rice)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'rice', subjects: ['rice', 'dal', 'curry', 'plate', 'plates', 'dish', 'dishes'], pattern: /\b(plated|plates|plating)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:rice|dal|curry|food)\b/i },
  { preset: 'pro-sand-drop', subject: 'curry', subjects: ['curry', 'dal', 'soup', 'salt', 'spice', 'spices'], pattern: /\b(seasoned|seasons|seasoning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:curry|dal|soup|food)\b[^.]*\b(?:salt|spices?|pepper|turmeric)\b/i },
  { preset: 'pro-water-flow', subject: 'fish', subjects: ['fish', 'chicken', 'meat', 'sink', 'basin', 'water'], pattern: /\b(defrosted|defrosts|defrosting|thawed|thaws|thawing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fish|chicken|meat)\b[^.]*\b(?:sink|basin|water|bowl)\b/i },
  { preset: 'pro-water-flow', subject: 'drain', subjects: ['drain', 'drains', 'sink', 'sinks', 'pipe', 'pipes'], pattern: /\b(unclogged|unclogs|unclogging|cleared|clears|clearing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:drains?|sinks?|pipes?)\b/i },
  { preset: 'pro-water-flow', subject: 'aquarium', subjects: ['aquarium', 'aquariums', 'tank', 'tanks', 'fish'], pattern: /\b(cleaned|cleans|cleaning|washed|washes|washing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:aquariums?|fish\s+tanks?)\b/i },
  { preset: 'pro-water-flow', subject: 'glass', subjects: ['glass', 'cup', 'cups', 'mug', 'mugs', 'sink', 'water'], pattern: /\b(rinsed|rinses|rinsing|filled|fills|filling|emptied|empties|emptying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:glass|cups?|mugs?)\b[^.]*\b(?:sink|water|juice|milk|tea)\b/i },
  { preset: 'pro-water-flow', subject: 'dog', subjects: ['dog', 'dogs', 'puppy', 'puppies', 'cat', 'cats', 'bucket', 'hose'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:dogs?|puppies|puppy|cats?)\b/i },
  { preset: 'pro-wood-creak', subject: 'furniture', subjects: ['furniture', 'chair', 'chairs', 'bench', 'benches', 'table', 'tables', 'room'], pattern: /\b(rearranged|rearranges|rearranging|arranged|arranges|arranging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:furniture|chairs?|bench(?:es)?|tables?)\b|\b(moved|moves|moving|lifted|lifts|lifting|carried|carries|carrying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bench(?:es)?|tables?|chairs?)\b/i },
  { preset: 'pro-stone-hit', subject: 'gravel', subjects: ['gravel', 'stones', 'yard', 'path', 'paths', 'rake'], pattern: /\b(raked|rakes|raking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?gravel\b/i },
  { preset: 'pro-marker-swipe', subject: 'mistake', subjects: ['mistake', 'mistakes', 'notebook', 'notebooks', 'page', 'pages', 'eraser'], pattern: /\b(erased|erases|erasing|rubbed out|rubbing out)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:mistakes?|errors?)\b[^.]*\b(?:notebooks?|pages?|paper|exercise\s+books?)\b/i },
  { preset: 'pro-sand-drop', subject: 'plants', subjects: ['plant', 'plants', 'seedling', 'seedlings', 'garden', 'soil', 'fertiliser', 'fertilizer'], pattern: /\b(fertilised|fertilized|fertilises|fertilizes|fertilising|fertilizing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:plants?|seedlings?|crops?|vegetables?)\b/i },
  { preset: 'pro-mop-slosh', subject: 'cowshed', subjects: ['cowshed', 'cowsheds', 'stable', 'stables', 'shed', 'sheds', 'bucket'], pattern: /\b(cleaned|cleans|cleaning|washed|washes|washing|scrubbed|scrubs|scrubbing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cowsheds?|stables?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'money', subjects: ['money', 'cash', 'purse', 'purses', 'wallet', 'wallets', 'counter'], pattern: /\b(tucked|tucks|tucking|received|receives|receiving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:money|cash)\b/i },
  { preset: 'pro-coin-drop', subject: 'vendor', subjects: ['vendor', 'vendors', 'shopkeeper', 'shopkeepers', 'stall', 'stalls', 'counter', 'coins'], pattern: /\b(paid|pays|paying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:vendors?|shopkeepers?|sellers?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'groceries', subjects: ['groceries', 'grocery', 'bag', 'bags', 'vegetables', 'shop'], pattern: /\b(bagged|bags|bagging|packed|packs|packing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:groceries|vegetables?)\b[^.]*\b(?:bags?|shop|market|stall|counter)\b/i },
  { preset: 'pro-ui-notify', subject: 'report', subjects: ['report', 'reports', 'email', 'emails', 'message', 'messages', 'office'], pattern: /\b(emailed|emails|emailing|sent|sends|sending)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:reports?|documents?|files?)\b[^.]*\b(?:office|manager|team|school|bank)\b|\b(emailed|emails|emailing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:reports?|documents?|files?|messages?)\b/i },
  { preset: 'pro-ui-toggle', subject: 'phone', subjects: ['phone', 'phones', 'call', 'calls', 'desk'], pattern: /\b(answered|answers|answering|picked up|picking up)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:phones?|calls?)\b/i },
  { preset: 'pro-footsteps', subject: 'road', subjects: ['road', 'roads', 'street', 'streets', 'crossing', 'lane', 'lanes'], pattern: /\b(crossed|crosses|crossing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:roads?|streets?|lanes?)\b/i },
  { preset: 'pro-keys-jingle', subject: 'bolt', subjects: ['bolt', 'bolts', 'latch', 'latches', 'door', 'doors', 'gate', 'gates'], pattern: /\b(slid|slides|sliding|lifted|lifts|lifting|raised|raises|raising)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bolts?|latch(?:es)?)\b/i },
  { preset: 'pro-keys-jingle', subject: 'seatbelt', subjects: ['seatbelt', 'seatbelts', 'belt', 'belts', 'buckle', 'buckles', 'car'], pattern: /\b(fastened|fastens|fastening|buckled|buckles|buckling|clicked|clicks|clicking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:seatbelts?|seat\s+belts?|belts?|buckles?)\b/i },
  { preset: 'pro-wood-knock', subject: 'rice', subjects: ['rice', 'mortar', 'mortars', 'pestle', 'grain'], pattern: /\b(pounded|pounds|pounding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:rice|grain)\b[^.]*\bmortars?\b/i },
  // A further everyday probe (2026-12-25, ~120 lines) found
  // the same class again: washing with a pressure washer,
  // blowing leaves with a leaf blower, shredding papers,
  // laminating a certificate, making coffee in an espresso
  // machine, cooking fries in an air fryer, cooking rice in
  // a rice cooker, running on a treadmill, riding an exercise
  // bike, watering roses, dusting photo frames, shaking dust
  // off a mat, pumping air into a football, carrying a basket
  // of mangoes, changing money at the bank, scanning a QR
  // code, printing/stapling a receipt, writing a bill,
  // labelling bottles, arranging jars, washing pots, putting
  // the kettle on the stove, feeding rabbits, cleaning a
  // birdcage, arranging flowers in a vase and tapping the
  // tabla were silent while credible own-made presets existed
  // and near tellings sounded (pressure-washed driveway,
  // shredder whirring, laminating machine humming, brewed
  // espresso, air fryer humming, rice cooker clicking,
  // treadmill humming, pedalled exercise bike, watered plants,
  // dusted shelves, shook rug, pumped tyre, scanned barcode,
  // printed boarding pass, stapled pages, wrote address,
  // arranged cups, washed glasses, kettle switched on, fed
  // hens, cleaned aquarium, beat tabla). The instrument must
  // be named for the appliance tellings, and object lists are
  // the guards: washing worries away by a pressure washer,
  // blowing leaves with no blower named, shredding a
  // reputation, laminating dreams, making a scene by an
  // espresso machine, cooking up a story by an air fryer,
  // cooking the books by a rice cooker, running out of time
  // on a treadmill, riding a wave past an exercise bike,
  // watering down a story among roses, dusting off old skills
  // by photo frames, shaking off criticism on a mat, pumping
  // a fist by a football, carrying a team past a basket,
  // changing her mind at the bank, scanning a crowd for a QR
  // code, printing a name on a receipt, stapling hopes to a
  // receipt, writing a poem on a bill, labelling feelings
  // among bottles, arranging a meeting among jars, washing
  // hands of it by pots, putting hopes on a kettle, feeding
  // curiosity among rabbits, cleaning up an act by a birdcage,
  // arranging a meeting among flowers and tapping into savings
  // by a tabla earn none of these. Established silence stays:
  // hung shirts/wet clothes, blew out lamp/candle, kicked/
  // bounced ball, dug soil/flowerbed, sowed/transplanted by
  // hand, garnished dish, marinated/deboned chicken, bought
  // vegetables, hailed taxi, rode/pedalled bicycle, turned
  // door handle, combed cat/hair, played harmonium/guitar,
  // blew conch, whistled tune, children singing, hens
  // clucking, crow cawing — no credible preset yet, or silent
  // by earlier design.
  // Switched/turned on is the same starting event as used/ran/
  // started, and two-word "pressure washed the driveway" is
  // the same spray as the hyphenated verb (probe 2026-12-25:
  // both were silent, and switched-on took the washing
  // machine's preset through the shared washer head noun).
  { preset: 'pro-pressure-washer', subject: 'washer', subjects: ['washer', 'washers', 'courtyard', 'driveway', 'deck', 'patio', 'wall', 'path', 'concrete', 'fence'], pattern: /\b(washed|washes|washing|cleaned|cleans|cleaning|sprayed|sprays|spraying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:courtyards?|driveways?|decks?|patios?|walls?|paths?|concrete|fences?|cars?|floors?)\b[^.]*\bpressure\s+washers?\b|\b(used|uses|using|ran|runs|running|started|starts|starting)\s+(?:the\s+|a\s+|her\s+|his\s+)?pressure\s+washers?\b|\b(switched|switches|switching|turned|turns|turning)\s+on\s+(?:the\s+|a\s+|her\s+|his\s+)?pressure\s+washers?\b|\b(switched|switches|switching|turned|turns|turning)\s+(?:the\s+|a\s+|her\s+|his\s+)?pressure\s+washers?\s+on\b|\bpressure\s+(washed|washes|washing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:courtyards?|driveways?|decks?|patios?|walls?|paths?|concrete|fences?|cars?|floors?)\b/i },
  { preset: 'pro-leaf-blower', subject: 'blower', subjects: ['blower', 'blowers', 'leaves', 'driveway', 'yard'], pattern: /\b(blew|blows|blowing|cleared|clears|clearing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?leaves\b[^.]*\bleaf\s+blowers?\b|\b(used|uses|using|ran|runs|running|started|starts|starting)\s+(?:the\s+|a\s+|her\s+|his\s+)?leaf\s+blowers?\b/i },
  { preset: 'pro-shredder', subject: 'papers', subjects: ['paper', 'papers', 'document', 'documents', 'file', 'files', 'letter', 'letters', 'shredder'], pattern: /\b(shredded|shreds|shredding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:papers?|documents?|files?|letters?|receipts?|bills?)\b/i },
  { preset: 'pro-laminating-machine', subject: 'certificate', subjects: ['certificate', 'certificates', 'photo', 'photos', 'document', 'documents', 'card', 'cards', 'laminator'], pattern: /\b(laminated|laminates|laminating)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:certificates?|photos?|documents?|cards?|passports?|licences?|licenses?)\b/i },
  { preset: 'pro-espresso-machine', subject: 'espresso', subjects: ['espresso', 'coffee', 'machine'], pattern: /\b(made|makes|making|brewed|brews|brewing|prepared|prepares|preparing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:coffee|espresso)\b[^.]*\bespresso\s+machines?\b/i },
  { preset: 'pro-air-fryer', subject: 'fryer', subjects: ['fryer', 'fryers', 'fries', 'potato', 'potatoes', 'chicken'], pattern: /\b(cooked|cooks|cooking|fried|fries|frying|baked|bakes|baking|roasted|roasts|roasting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fries|potatoes?|chicken|fish|snacks?|food)\b[^.]*\bair\s+fryers?\b|\b(air-fried|air-fries|air-frying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fries|potatoes?|chicken|fish|snacks?)\b/i },
  { preset: 'pro-rice-cooker', subject: 'cooker', subjects: ['cooker', 'cookers', 'rice'], pattern: /\b(cooked|cooks|cooking|steamed|steams|steaming|boiled|boils|boiling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?rice\b[^.]*\brice\s+cookers?\b/i },
  { preset: 'pro-treadmill', subject: 'treadmill', subjects: ['treadmill', 'treadmills', 'gym'], pattern: /\b(ran|runs|running|walked|walks|walking|jogged|jogs|jogging)\s+(?:\w+ly\s+)?on\s+(?:the\s+|a\s+|her\s+|his\s+)?treadmills?\b/i },
  { preset: 'pro-exercise-bike', subject: 'bike', subjects: ['bike', 'bikes', 'gym'], pattern: /\b(rode|rides|riding|pedalled|pedaled|pedals|pedalling|pedaling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:exercise|stationary|spin)\s+bikes?\b/i },
  { preset: 'pro-water-flow', subject: 'roses', subjects: ['rose', 'roses', 'marigold', 'marigolds', 'garden', 'plants', 'watering'], pattern: /\b(watered|waters|watering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:roses?|marigolds?|jasmine|sunflowers?|tulips?|orchids?|hibiscus)\b/i },
  { preset: 'pro-soft-slide', subject: 'frames', subjects: ['frame', 'frames', 'photo', 'photos', 'picture', 'pictures', 'cloth'], pattern: /\b(dusted|dusts|dusting|wiped|wipes|wiping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:photo\s+|picture\s+)?frames?\b/i },
  { preset: 'pro-leaf-rustle', subject: 'mat', subjects: ['mat', 'mats', 'rug', 'rugs', 'carpet', 'carpets', 'dust'], pattern: /\b(shook|shakes|shaking)\s+(?:the\s+)?dust\s+(?:off|from)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:mats?|rugs?|carpets?|blankets?)\b/i },
  { preset: 'pro-pump', subject: 'football', subjects: ['football', 'footballs', 'basketball', 'basketballs', 'volleyball', 'volleyballs', 'ball', 'balls', 'pump'], pattern: /\b(pumped|pumps|pumping)\s+(?:the\s+|a\s+)?air\b[^.]*\b(?:footballs?|basketballs?|volleyballs?|balls?|tyres?|tires?)\b|\b(pumped|pumps|pumping)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:footballs?|basketballs?|volleyballs?)\b/i },
  { preset: 'pro-wood-creak', subject: 'basket', subjects: ['basket', 'baskets', 'mangoes', 'vegetables', 'fruit'], pattern: /\b(carried|carries|carrying|lifted|lifts|lifting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?baskets?\b/i },
  { preset: 'pro-paper-shuffle', subject: 'money', subjects: ['money', 'currency', 'cash', 'bank', 'counter'], pattern: /\b(changed|changes|changing|exchanged|exchanges|exchanging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:money|currency|cash|notes?)\b[^.]*\b(?:bank|counter|shop|stall)\b/i },
  { preset: 'pro-machine-beep', subject: 'code', subjects: ['code', 'codes', 'qr', 'phone', 'shop', 'counter'], pattern: /\b(scanned|scans|scanning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:qr\s+|payment\s+)?codes?\b/i },
  { preset: 'pro-printer', subject: 'receipt', subjects: ['receipt', 'receipts', 'bill', 'bills', 'invoice', 'invoices', 'printer'], pattern: /\b(printed|prints|printing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:receipts?|bills?|invoices?)\b/i },
  { preset: 'pro-stamp', subject: 'receipt', subjects: ['receipt', 'receipts', 'bill', 'bills', 'invoice', 'invoices', 'pages'], pattern: /\b(stapled|staples|stapling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:receipts?|bills?|invoices?)\b/i },
  { preset: 'pro-pen-stroke', subject: 'bill', subjects: ['bill', 'bills', 'invoice', 'invoices', 'receipt', 'receipts', 'pen', 'notebook'], pattern: /\b(wrote|writes|writing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bills?|invoices?|receipts?)\b/i },
  { preset: 'pro-soft-slide', subject: 'bottles', subjects: ['bottle', 'bottles', 'jar', 'jars', 'file', 'files', 'box', 'boxes', 'label', 'labels'], pattern: /\b(labelled|labeled|labels|labelling|labeling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bottles?|jars?|files?|boxes?|packets?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'jars', subjects: ['jar', 'jars', 'bottle', 'bottles', 'pantry', 'shelf', 'shelves'], pattern: /\b(arranged|arranges|arranging|stacked|stacks|stacking|lined up|lining up)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:jars?|bottles?)\b/i },
  { preset: 'pro-water-flow', subject: 'pots', subjects: ['pot', 'pots', 'pan', 'pans', 'sink', 'dishes'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing|scrubbed|scrubs|scrubbing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:pots?|pans?|kadhai|woks?)\b/i },
  { preset: 'pro-kettle-on', subject: 'kettle', subjects: ['kettle', 'kettles', 'stove', 'hob'], pattern: /\b(put|puts|putting|placed|places|placing|set|sets|setting)\s+(?:the\s+|a\s+|her\s+|his\s+)?kettles?\s+on\b/i },
  { preset: 'pro-sand-drop', subject: 'rabbits', subjects: ['rabbit', 'rabbits', 'fish', 'grain', 'feed'], pattern: /\b(fed|feeds|feeding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:rabbits?|fish|turtles?|parrots?)\b/i },
  { preset: 'pro-soft-slide', subject: 'birdcage', subjects: ['birdcage', 'birdcages', 'cage', 'cages', 'balcony'], pattern: /\b(cleaned|cleans|cleaning|washed|washes|washing|scrubbed|scrubs|scrubbing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:birdcages?|cages?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'flowers', subjects: ['flower', 'flowers', 'vase', 'vases', 'bouquet', 'bouquets'], pattern: /\b(arranged|arranges|arranging|placed|places|placing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:flowers?|bouquets?)\b[^.]*\bvases?\b/i },
  { preset: 'pro-drum-beat', subject: 'tabla', subjects: ['tabla', 'dhol', 'mridangam', 'pakhawaj', 'drum', 'drums'], pattern: /\b(tapped|taps|tapping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tabla|dhol|mridangam|pakhawaj)\b/i },
  // A further everyday probe (2026-12-25, ~230 lines) found
  // the same object-list class again: cleaning the table/
  // desk/fridge/kitchen counter/ceiling corners, washing the
  // kitchen sink, beating the rug, filling the petrol tank,
  // changing the tyre, loading vegetables/hay, measuring
  // cloth, shelving books, copying notes, painting a picture
  // on paper, carrying sand/a bucket/a sack/luggage, lifting
  // the pot, pulling the chair, packing/taping/sealing a box,
  // weighing/addressing/delivering/receiving/opening/
  // unpacking a parcel or letter, washing spoons, dusting
  // books, raking soil, spreading manure, feeding goats,
  // sorting fish/vegetables, paying for tickets, posting/
  // mailing/sealing a letter, writing on the whiteboard and
  // drying hair with the dryer were silent while credible
  // own-made presets existed and near tellings sounded
  // (wiped counter, cleaned sink, shook rug, pumped tyre,
  // loaded crates, measured flour, arranged books, wrote
  // notes, painted wall, shovelled sand, carried basket,
  // lifted table, pushed table, packed vegetables, weighed
  // tomatoes, wrote address, delivered parcels, unwrapped
  // parcel, washed dishes, dusted bookshelf, raked gravel,
  // fertilised plants, fed hens, sorted letters, paid
  // vendor, wrote on blackboard, dried hair with a hair
  // dryer). Object lists are the guards: cleaning up an act
  // by a counter, washing hands of it by a sink, beating the
  // odds by a rug, filling silence with petrol, changing her
  // mind by a tyre, loading a question onto vegetables,
  // measuring words by cloth, shelving plans among books,
  // copying a style in notes, painting a rosy picture with
  // no paper named, carrying a team past sand/a bucket/a
  // sack/luggage, lifting spirits over a pot, pulling
  // strings by a chair, packing a punch by a box, sealing
  // fate by a box/envelope, weighing words by a parcel,
  // addressing a crowd by a parcel, delivering a speech by
  // a letter, receiving praise by a parcel, opening a heart
  // by a parcel, washing hands of it by spoons, dusting off
  // skills among books, raking over the past in soil,
  // spreading rumours over manure, feeding curiosity among
  // goats, sorting thoughts among fish/vegetables, paying a
  // compliment for tickets, posting thoughts by a post
  // office, writing a poem beside a whiteboard and drying
  // tears by a dryer earn none of these. Established
  // silence stays: hung shirts/wet clothes/towel, dried
  // clothes on the line, sawed/sanded wood/table, tightened
  // screw, knitted by hand, embroidered cloth, threaded
  // needle, mixed mortar/cement, wrapped/tied parcel,
  // bought/sold vegetables, dug soil, milked buffalo/cow/
  // goat, collected eggs, brushed teeth by hand, combed
  // hair, tied shoelaces, buttoned shirt, blew trumpet,
  // hens clucking, crow cawing — no credible preset yet, or
  // silent by earlier design.
  { preset: 'pro-soft-slide', subject: 'counter', subjects: ['counter', 'counters', 'table', 'tables', 'desk', 'desks', 'fridge', 'fridges', 'refrigerator', 'corner', 'corners', 'cloth'], pattern: /\b(cleaned|cleans|cleaning|scrubbed|scrubs|scrubbing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:counters?|tables?|desks?|fridges?|refrigerators?|corners?)\b/i },
  { preset: 'pro-mop-slosh', subject: 'sink', subjects: ['sink', 'sinks', 'kitchen', 'basin', 'water'], pattern: /\b(washed|washes|washing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?sinks?\b/i },
  { preset: 'pro-leaf-rustle', subject: 'rug', subjects: ['rug', 'rugs', 'carpet', 'carpets', 'mat', 'mats', 'dust'], pattern: /\b(beat|beats|beating)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:rugs?|carpets?|mats?)\b/i },
  { preset: 'pro-water-flow', subject: 'petrol', subjects: ['petrol', 'diesel', 'fuel', 'tank', 'tanks', 'pump'], pattern: /\b(filled|fills|filling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:petrol|diesel|fuel)(?:\s+tanks?)?\b|\b(filled|fills|filling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?tanks?\s+with\s+(?:petrol|diesel|fuel)\b/i },
  { preset: 'pro-metal-clatter', subject: 'tyre', subjects: ['tyre', 'tyres', 'tire', 'tires', 'wheel', 'wheels', 'car', 'road'], pattern: /\b(changed|changes|changing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tyres?|tires?|wheels?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'vegetables', subjects: ['vegetable', 'vegetables', 'fruit', 'hay', 'straw', 'fodder', 'rickshaw', 'cart'], pattern: /\b(loaded|loads|loading)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:vegetables?|fruit|hay|straw|fodder)\b/i },
  { preset: 'pro-soft-slide', subject: 'cloth', subjects: ['cloth', 'fabric', 'tape', 'table'], pattern: /\b(measured|measures|measuring)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cloth|fabric)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'books', subjects: ['book', 'books', 'shelf', 'shelves', 'library'], pattern: /\b(shelved|shelves|shelving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?books?\b/i },
  { preset: 'pro-pen-stroke', subject: 'notes', subjects: ['note', 'notes', 'answer', 'answers', 'homework', 'notebook', 'board'], pattern: /\b(copied|copies|copying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:notes?|answers?|homework)\b/i },
  { preset: 'pro-soft-slide', subject: 'picture', subjects: ['picture', 'pictures', 'drawing', 'drawings', 'portrait', 'portraits', 'paper', 'canvas'], pattern: /\b(painted|paints|painting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:pictures?|drawings?|portraits?)\b[^.]*\b(?:paper|canvas|board)\b/i },
  { preset: 'pro-sand-drop', subject: 'sand', subjects: ['sand', 'soil', 'site', 'cart', 'sack'], pattern: /\b(carried|carries|carrying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:sand|soil)\b/i },
  { preset: 'pro-metal-clatter', subject: 'bucket', subjects: ['bucket', 'buckets', 'pail', 'pails', 'well', 'water'], pattern: /\b(carried|carries|carrying|lifted|lifts|lifting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:buckets?|pails?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'pot', subjects: ['pot', 'pots', 'pan', 'pans', 'stove'], pattern: /\b(lifted|lifts|lifting|carried|carries|carrying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:pots?|pans?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'sack', subjects: ['sack', 'sacks', 'rice', 'grain', 'store'], pattern: /\b(carried|carries|carrying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?sacks?\b/i },
  { preset: 'pro-wood-creak', subject: 'luggage', subjects: ['luggage', 'suitcase', 'suitcases', 'bag', 'bags', 'stairs', 'platform'], pattern: /\b(carried|carries|carrying|lifted|lifts|lifting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:luggage|suitcases?)\b/i },
  { preset: 'pro-wood-creak', subject: 'chair', subjects: ['chair', 'chairs', 'bench', 'benches', 'table', 'tables', 'sofa', 'sofas'], pattern: /\b(pulled|pulls|pulling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:chairs?|bench(?:es)?|tables?|sofas?)\b/i },
  { preset: 'pro-cardboard-hit', subject: 'box', subjects: ['box', 'boxes', 'carton', 'cartons', 'books'], pattern: /\b(packed|packs|packing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:box(?:es)?|cartons?)\b/i },
  { preset: 'pro-soft-slide', subject: 'box', subjects: ['box', 'boxes', 'carton', 'cartons', 'tape'], pattern: /\b(taped|tapes|taping|sealed|seals|sealing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:box(?:es)?|cartons?)\b/i },
  { preset: 'pro-balance-shift', subject: 'parcel', subjects: ['parcel', 'parcels', 'package', 'packages', 'scales', 'counter'], pattern: /\b(weighed|weighs|weighing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:parcels?|packages?)\b/i },
  { preset: 'pro-pen-stroke', subject: 'parcel', subjects: ['parcel', 'parcels', 'envelope', 'envelopes', 'letter', 'letters', 'pen'], pattern: /\b(addressed|addresses|addressing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:parcels?|envelopes?|letters?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'letter', subjects: ['letter', 'letters', 'envelope', 'envelopes', 'house'], pattern: /\b(delivered|delivers|delivering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:letters?|envelopes?)\b/i },
  { preset: 'pro-cardboard-hit', subject: 'parcel', subjects: ['parcel', 'parcels', 'package', 'packages', 'door'], pattern: /\b(received|receives|receiving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:parcels?|packages?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'parcel', subjects: ['parcel', 'parcels', 'package', 'packages', 'table', 'room'], pattern: /\b(opened|opens|opening|unpacked|unpacks|unpacking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:parcels?|packages?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'spoons', subjects: ['spoon', 'spoons', 'fork', 'forks', 'knife', 'knives', 'cutlery', 'sink'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:spoons?|forks?|knives|cutlery)\b/i },
  { preset: 'pro-soft-slide', subject: 'books', subjects: ['book', 'books', 'novel', 'novels', 'shelf', 'shelves', 'cloth'], pattern: /\b(dusted|dusts|dusting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:books?|novels?)\b/i },
  { preset: 'pro-broom-sweep', subject: 'soil', subjects: ['soil', 'earth', 'ground', 'garden', 'rake'], pattern: /\b(raked|rakes|raking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:soil|earth|ground)\b/i },
  { preset: 'pro-sand-drop', subject: 'manure', subjects: ['manure', 'compost', 'fertiliser', 'fertilizer', 'field', 'garden'], pattern: /\b(spread|spreads|spreading)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:manure|compost|fertiliser|fertilizer)\b/i },
  { preset: 'pro-sand-drop', subject: 'goats', subjects: ['goat', 'goats', 'cow', 'cows', 'sheep', 'pig', 'pigs', 'buffalo', 'feed', 'pen'], pattern: /\b(fed|feeds|feeding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:goats?|cows?|sheep|pigs?|buffalo(?:es)?)\b/i },
  { preset: 'pro-water-flow', subject: 'fish', subjects: ['fish', 'deck', 'market', 'basket'], pattern: /\b(sorted|sorts|sorting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?fish\b/i },
  { preset: 'pro-leaf-rustle', subject: 'vegetables', subjects: ['vegetable', 'vegetables', 'fruit', 'tomato', 'tomatoes', 'market'], pattern: /\b(sorted|sorts|sorting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:vegetables?|fruit|tomatoes?)\b/i },
  { preset: 'pro-coin-drop', subject: 'tickets', subjects: ['ticket', 'tickets', 'fare', 'meal', 'bill', 'counter', 'coins'], pattern: /\b(paid|pays|paying)\s+for\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tickets?|fare|meal|bill|journey|ride)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'letter', subjects: ['letter', 'letters', 'parcel', 'parcels', 'package', 'packages', 'post', 'mailbox'], pattern: /\b(posted|posts|posting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:letters?|parcels?|packages?)\b[^.]*\b(?:post\s+office|mailbox|letterbox|postbox)\b|\b(mailed|mails|mailing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:letters?|parcels?|packages?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'envelope', subjects: ['envelope', 'envelopes', 'letter', 'letters', 'desk'], pattern: /\b(sealed|seals|sealing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:envelopes?|letters?)\b/i },
  { preset: 'pro-marker-swipe', subject: 'whiteboard', subjects: ['whiteboard', 'whiteboards', 'marker', 'lesson'], pattern: /\b(wrote|writes|writing|drew|draws|drawing)\s+(?:\w+\s+){0,4}?on\s+(?:the\s+|a\s+)?whiteboards?\b/i },
  { preset: 'pro-hair-dryer', subject: 'dryer', subjects: ['dryer', 'dryers', 'hair'], pattern: /\b(dried|dries|drying)\s+(?:her\s+|his\s+|the\s+)?hair\b[^.]*\bdryers?\b/i },
  // A further everyday probe (2026-12-25, 181 lines) found
  // the same object-list class again: washing windows,
  // scrambling eggs, roasting potatoes, grilling vegetables,
  // cooking pasta, spreading jam, scrubbing/cleaning/washing
  // potatoes and mushrooms, picking apples/berries, shearing
  // sheep, launching a boat, driving a bus,
  // catching a train, buying a ticket, raising blinds,
  // changing channel, delivering a newspaper, dropping a
  // letter in the box, collecting mail, sending/receiving a
  // message, deleting an email, framing a photo, shaking a
  // tambourine, snapping fingers, lifting weights, climbing/
  // descending a hill, crossing a bridge, pushing a swing,
  // bathing a baby, distributing books, collecting homework,
  // marking/grading papers, sweeping a classroom, arranging
  // desks, cleaning a blackboard, cutting cloth, scrubbing a
  // collar, cleaning shoes, buckling a bag, loading/unloading
  // luggage, clearing plates, putting away dishes, defrosting
  // a fridge, preheating an oven, setting a timer, unplugging
  // a charger, spilling water, hanging a lantern, garlanding
  // a statue, shovelling snow, salting a path, adding salt
  // and gathering firewood were silent while credible own-made
  // presets existed and near tellings sounded (wiped windows,
  // fried eggs, roasted peanuts, grilled fish, simmered dal,
  // buttered toast, washed vegetables, picked tomatoes,
  // jingled bangles, boarded bus, paid for tickets, delivered
  // letter, emailed report, message pinged, hung painting,
  // snapped pencil, lifted heavy box, climbed ladder,
  // descended stairs, crossed road, swung on swing, bathed
  // buffalo, sorted letters, underlined sentence, swept
  // stairs, arranged chairs, erased board, cut paper, polished
  // shoes, buckled belt, loaded crates, cleared table, dried
  // plates, defrosted fish, baked cake, set alarm, plugged
  // charger, bucket overflowed, arranged flowers, shovelled
  // sand, sprinkled salt). Object lists are the guards:
  // washing hands of it by windows/potatoes, scrambling
  // thoughts by eggs, cooking the books by pasta, spreading
  // rumours on toast, picking a fight by apples, shearing
  // through traffic by sheep, launching a career by boat, driving everyone mad on a
  // bus, catching a cold on a train, buying a story by a
  // ticket, raising her voice by blinds, changing her mind
  // by a channel, delivering a speech by a newspaper,
  // collecting thoughts by mail/homework, sending love by
  // message, receiving praise by message, deleting doubts
  // by email, framing a debate by a photo, shaking with
  // laughter by a tambourine, snapping at children by
  // fingers, lifting spirits by weights, climbing the ranks by a hill, crossing a line by a bridge,
  // pushing luck by a swing, bathing in light by a baby,
  // distributing blame among books, marking improvement by
  // papers, sweeping her eyes over a classroom, arranging
  // a meeting by desks, cleaning up an act by a blackboard/
  // mushrooms/shoes, cutting corners by cloth, scrubbing a
  // plan by a collar/potatoes, buckling under pressure by a
  // bag, loading a question onto luggage, clearing her name
  // by plates, putting away fears by dishes, defrosting
  // relations by a fridge, preheating a debate by an oven,
  // setting her heart by a timer, unplugging from work by a
  // charger, spilling a secret by water, hanging hopes by a
  // lantern, garlanding a speech by a statue, shovelling
  // blame by snow, salting away savings by a path, adding
  // insult by salt and gathering thoughts by firewood earn
  // none of these. Established silence stays: opened/closed
  // window, opened/closed fridge, milked goat, saddled
  // horse, rode horse
  // (no hoof preset), threw/caught ball, read/told story,
  // prayed, hung shirts, collected eggs, bought vegetables,
  // wrapped parcel, hens clucking, crow cawing.
  { preset: 'pro-water-flow', subject: 'windows', subjects: ['window', 'windows', 'pane', 'panes', 'glass', 'cloth'], pattern: /\b(washed|washes|washing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:windows?|panes?)\b/i },
  { preset: 'pro-oil-sizzle', subject: 'eggs', subjects: ['egg', 'eggs', 'pan', 'potato', 'potatoes', 'vegetable', 'vegetables', 'coals'], pattern: /\b(scrambled|scrambles|scrambling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?eggs?\b|\b(roasted|roasts|roasting|grilled|grills|grilling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:potatoes?|vegetables?|corn|aubergines?|eggplants?)\b/i },
  { preset: 'pro-water-boil', subject: 'pasta', subjects: ['pasta', 'noodles', 'spaghetti', 'pot', 'water'], pattern: /\b(cooked|cooks|cooking|boiled|boils|boiling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:pasta|noodles|spaghetti)\b/i },
  { preset: 'pro-soft-slide', subject: 'toast', subjects: ['toast', 'bread', 'jam', 'butter', 'knife'], pattern: /\b(spread|spreads|spreading)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:jam|butter|marmalade|honey)\s+on\b/i },
  { preset: 'pro-water-flow', subject: 'potatoes', subjects: ['potato', 'potatoes', 'mushroom', 'mushrooms', 'carrot', 'carrots', 'sink', 'bowl'], pattern: /\b(scrubbed|scrubs|scrubbing|cleaned|cleans|cleaning|washed|washes|washing|rinsed|rinses|rinsing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:potatoes?|mushrooms?|carrots?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'apples', subjects: ['apple', 'apples', 'berry', 'berries', 'pear', 'pears', 'plum', 'plums', 'grape', 'grapes', 'orchard', 'tree'], pattern: /\b(picked|picks|picking|plucked|plucks|plucking|gathered|gathers|gathering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:apples?|berries|pears?|plums?|grapes?|oranges?|lemons?|guavas?)\b/i },
  { preset: 'pro-hair-clippers', subject: 'sheep', subjects: ['sheep', 'wool', 'fleece', 'clippers', 'shears'], pattern: /\b(sheared|shearing|clipped|clipping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?sheep\b/i },
  { preset: 'pro-water-splash', subject: 'boat', subjects: ['boat', 'boats', 'ferry', 'river', 'lake', 'shore', 'water'], pattern: /\b(launched|launches|launching)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:boats?|ferries|ferry|rafts?)\b/i },
  { preset: 'pro-truck-pass', subject: 'bus', subjects: ['bus', 'buses', 'coach', 'van', 'vans', 'road'], pattern: /\b(drove|drives|driving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bus|buses|coach(?:es)?|vans?)\b/i },
  { preset: 'pro-footsteps', subject: 'train', subjects: ['train', 'trains', 'bus', 'buses', 'ferry', 'station', 'platform', 'steps'], pattern: /\b(caught|catches|catching)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:trains?|bus|buses|ferries|ferry)\b/i },
  { preset: 'pro-coin-drop', subject: 'ticket', subjects: ['ticket', 'tickets', 'pass', 'passes', 'fare', 'counter', 'coins'], pattern: /\b(bought|buys|buying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tickets?|passes|fare)\b/i },
  { preset: 'pro-soft-slide', subject: 'blinds', subjects: ['blind', 'blinds', 'curtain', 'curtains', 'window', 'windows'], pattern: /\b(raised|raises|raising|lowered|lowers|lowering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:blinds?|curtains?)\b/i },
  { preset: 'pro-ui-toggle', subject: 'channel', subjects: ['channel', 'channels', 'television', 'tv', 'remote'], pattern: /\b(changed|changes|changing|switched|switches|switching)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?channels?\b/i },
  { preset: 'pro-paper-shuffle', subject: 'newspaper', subjects: ['newspaper', 'newspapers', 'paper', 'papers', 'letter', 'letters', 'mail', 'box', 'gate'], pattern: /\b(delivered|delivers|delivering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?newspapers?\b|\b(dropped|drops|dropping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:letters?|envelopes?)\s+(?:in|into)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:box|mailbox|letterbox|postbox)\b|\b(collected|collects|collecting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:mail|letters?|post)\b/i },
  { preset: 'pro-ui-notify', subject: 'message', subjects: ['message', 'messages', 'phone', 'email', 'emails', 'inbox'], pattern: /\b(sent|sends|sending|received|receives|receiving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:messages?|texts?)\b/i },
  { preset: 'pro-ui-toggle', subject: 'email', subjects: ['email', 'emails', 'message', 'messages', 'inbox', 'phone'], pattern: /\b(deleted|deletes|deleting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:emails?|messages?|texts?)\b/i },
  { preset: 'pro-wood-knock', subject: 'photo', subjects: ['photo', 'photos', 'photograph', 'photographs', 'picture', 'pictures', 'frame', 'frames', 'wall'], pattern: /\b(framed|framing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:photos?|photographs?|pictures?|portraits?)\b/i },
  { preset: 'pro-keys-jingle', subject: 'tambourine', subjects: ['tambourine', 'tambourines', 'bells', 'fair', 'music'], pattern: /\b(shook|shakes|shaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?tambourines?\b/i },
  { preset: 'pro-branch-snap', subject: 'fingers', subjects: ['finger', 'fingers', 'hand', 'hands'], pattern: /\b(snapped|snaps|snapping|clicked|clicks|clicking)\s+(?:her\s+|his\s+|the\s+)?fingers?\b/i },
  { preset: 'pro-metal-clatter', subject: 'weights', subjects: ['weight', 'weights', 'dumbbell', 'dumbbells', 'barbell', 'gym'], pattern: /\b(lifted|lifts|lifting|raised|raises|raising)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:weights?|dumbbells?|barbells?)\b/i },
  { preset: 'pro-footsteps', subject: 'hill', subjects: ['hill', 'hills', 'bridge', 'bridges', 'path', 'steps', 'slope'], pattern: /\b(climbed|climbs|climbing|descended|descends|descending)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:hills?|slopes?)\b|\b(crossed|crosses|crossing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bridges?|footbridges?)\b/i },
  { preset: 'pro-wood-creak', subject: 'swing', subjects: ['swing', 'swings', 'garden', 'rope', 'ropes', 'seat'], pattern: /\b(pushed|pushes|pushing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?swings?\b/i },
  { preset: 'pro-water-flow', subject: 'baby', subjects: ['baby', 'babies', 'tub', 'bath', 'water', 'soap'], pattern: /\b(bathed|bathes|bathing|washed|washes|washing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:baby|babies)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'books', subjects: ['book', 'books', 'homework', 'class', 'students', 'desk'], pattern: /\b(distributed|distributes|distributing|handed|hands|handing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:books?|worksheets?|papers?)\b|\b(collected|collects|collecting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:homework|worksheets?)\b/i },
  { preset: 'pro-pen-stroke', subject: 'papers', subjects: ['paper', 'papers', 'homework', 'exam', 'exams', 'pen', 'desk'], pattern: /\b(marked|marks|marking|graded|grades|grading)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:papers?|homework|scripts?|essays?)\b/i },
  { preset: 'pro-broom-sweep', subject: 'classroom', subjects: ['classroom', 'classrooms', 'hall', 'floor', 'broom', 'dust'], pattern: /\b(swept|sweeps|sweeping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:classrooms?)\b/i },
  { preset: 'pro-wood-creak', subject: 'desks', subjects: ['desk', 'desks', 'bench', 'benches', 'classroom', 'table', 'tables'], pattern: /\b(arranged|arranges|arranging|moved|moves|moving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:desks?|bench(?:es)?)\b/i },
  { preset: 'pro-marker-swipe', subject: 'blackboard', subjects: ['blackboard', 'blackboards', 'board', 'chalk', 'duster'], pattern: /\b(cleaned|cleans|cleaning|wiped|wipes|wiping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:blackboards?|whiteboards?)\b/i },
  { preset: 'pro-scissors-snip', subject: 'cloth', subjects: ['cloth', 'fabric', 'scissors', 'table', 'thread'], pattern: /\b(cut|cuts|cutting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cloth|fabric)\b[^.]*\b(?:scissors|shears)\b/i },
  { preset: 'pro-water-flow', subject: 'collar', subjects: ['collar', 'collars', 'shirt', 'shirts', 'soap', 'basin'], pattern: /\b(scrubbed|scrubs|scrubbing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:collars?|cuffs?)\b/i },
  { preset: 'pro-soft-slide', subject: 'shoes', subjects: ['shoe', 'shoes', 'boot', 'boots', 'brush', 'cloth', 'door'], pattern: /\b(cleaned|cleans|cleaning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:shoes?|boots?|sandals?)\b/i },
  { preset: 'pro-keys-jingle', subject: 'bag', subjects: ['bag', 'bags', 'strap', 'straps', 'buckle', 'station'], pattern: /\b(buckled|buckles|buckling|fastened|fastens|fastening)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bags?|straps?)\b/i },
  { preset: 'pro-wood-creak', subject: 'luggage', subjects: ['luggage', 'suitcase', 'suitcases', 'bag', 'bags', 'bus', 'train', 'platform'], pattern: /\b(loaded|loads|loading|unloaded|unloads|unloading)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:luggage|suitcases?|bags?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'plates', subjects: ['plate', 'plates', 'dish', 'dishes', 'cupboard', 'table', 'sink'], pattern: /\b(cleared|clears|clearing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:plates?|dishes)\b|\b(put|puts|putting)\s+away\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:dishes|plates?|cups?|glasses)\b/i },
  { preset: 'pro-water-flow', subject: 'fridge', subjects: ['fridge', 'fridges', 'refrigerator', 'freezer', 'ice', 'water'], pattern: /\b(defrosted|defrosts|defrosting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fridges?|refrigerators?|freezers?)\b/i },
  { preset: 'pro-oven-tick', subject: 'oven', subjects: ['oven', 'ovens', 'cake', 'bread', 'kitchen'], pattern: /\b(preheated|preheats|preheating|heated|heats|heating)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?ovens?\b/i },
  { preset: 'pro-gear-turn', subject: 'timer', subjects: ['timer', 'timers', 'clock', 'stove', 'kitchen'], pattern: /\b(set|sets|setting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?timers?\b/i },
  { preset: 'pro-ui-toggle', subject: 'charger', subjects: ['charger', 'chargers', 'phone', 'laptop', 'plug', 'socket'], pattern: /\b(unplugged|unplugs|unplugging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:chargers?|phones?|laptops?)\b/i },
  { preset: 'pro-water-splash', subject: 'water', subjects: ['water', 'floor', 'bucket', 'glass', 'jug'], pattern: /\b(spilled|spills|spilling|splashed|splashes|splashing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?water\b/i },
  { preset: 'pro-metal-clatter', subject: 'lantern', subjects: ['lantern', 'lanterns', 'lamp', 'lamps', 'door', 'hook'], pattern: /\b(hung|hangs|hanging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:lanterns?|lamps?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'statue', subjects: ['statue', 'statues', 'garland', 'garlands', 'flowers', 'temple'], pattern: /\b(garlanded|garlands|garlanding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:statues?|idols?|portraits?)\b/i },
  { preset: 'pro-sand-drop', subject: 'snow', subjects: ['snow', 'path', 'shovel', 'salt', 'grit', 'steps'], pattern: /\b(shovelled|shovels|shovelling|shoveled|shoveling|cleared|clears|clearing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?snow\b|\b(salted|salts|salting|gritted|grits|gritting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:paths?|steps?|pavements?|driveways?)\b/i },
  { preset: 'pro-sand-drop', subject: 'salt', subjects: ['salt', 'curry', 'pot', 'spoon', 'kitchen'], pattern: /\b(added|adds|adding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:salt|sugar|spices?)\b/i },
  { preset: 'pro-wood-knock', subject: 'firewood', subjects: ['firewood', 'wood', 'logs', 'forest', 'axe'], pattern: /\b(gathered|gathers|gathering|collected|collects|collecting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:firewood|wood|logs?|sticks?)\b/i },
  // Bare-object tellings (probe 2026-12-25): the same everyday
  // events the context rules above hear only with a place or
  // instrument phrase ("pounded the chillies in the mortar",
  // "served tea to the guests") were silent in the plain form
  // narration actually uses ("She served the tea"). The object
  // list is the guard, as everywhere: metaphor objects (served
  // her time, pounded her chest, filed for divorce) name none
  // of these things and stay silent.
  { preset: 'pro-wood-knock', subject: 'chillies', subjects: ['chillies', 'chilli', 'garlic', 'ginger', 'spices', 'mortar'], pattern: /\b(pounded|pounds|pounding|crushed|crushes|crushing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:chillies|chilis|garlic|ginger|spices?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'potatoes', subjects: ['potato', 'potatoes', 'bowl', 'bowls', 'fork'], pattern: /\b(mashed|mashes|mashing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?potatoes?\b/i },
  { preset: 'pro-soft-slide', subject: 'poster', subjects: ['poster', 'posters', 'notice', 'notices', 'photo', 'wall', 'board'], pattern: /\b(pasted|pastes|pasting|pinned|pins|pinning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:posters?|notices?|photos?|pictures?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'ticket', subjects: ['ticket', 'tickets', 'letter', 'letters', 'note', 'notes', 'receipt'], pattern: /\b(handed|hands|handing|gave|gives|giving)\s+(?:her\s+|him\s+|them\s+)?(?:the\s+|a\s+)?(?:\w+\s+)?(?:tickets?|letters?|notes?|receipts?)\b/i },
  { preset: 'pro-keys-jingle', subject: 'padlock', subjects: ['padlock', 'padlocks', 'lock', 'locks', 'key', 'keys', 'gate', 'door'], pattern: /\b(opened|opens|opening|closed|closes|closing|locked|locks|locking|unlocked|unlocks|unlocking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?padlocks?\b/i },
  { preset: 'pro-soft-slide', subject: 'thread', subjects: ['thread', 'yarn', 'string', 'rope', 'spool', 'wool'], pattern: /\b(wound|winds|winding|coiled|coils|coiling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:thread|yarn|string|rope|wool)\b/i },
  { preset: 'pro-stone-hit', subject: 'bricks', subjects: ['brick', 'bricks', 'block', 'blocks', 'stone', 'stones'], pattern: /\b(carried|carries|carrying|hauled|hauls|hauling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bricks?|blocks?|stones?)\b/i },
  { preset: 'pro-cardboard-hit', subject: 'parcels', subjects: ['parcel', 'parcels', 'package', 'packages', 'crate', 'crates', 'basket', 'baskets', 'sack', 'sacks', 'grain', 'box', 'boxes'], pattern: /\b(delivered|delivers|delivering|loaded|loads|loading|unloaded|unloads|unloading)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:parcels?|packages?|crates?|baskets?|sacks?|grain|boxes?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'tea', subjects: ['tea', 'coffee', 'rice', 'dal', 'curry', 'soup', 'cup', 'cups', 'plate', 'plates', 'tray'], pattern: /\b(served|serves|serving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tea|coffee|rice|dal|curry|soup|food|lunch|dinner|breakfast)\b/i },
  { preset: 'pro-footsteps', subject: 'stairs', subjects: ['stairs', 'staircase', 'steps'], pattern: /\b(ran|runs|running|rushed|rushes|rushing|hurried|hurries|hurrying|walked|walks|walking|climbed|climbs|climbing)\s+(upstairs|downstairs)\b/i },
  { preset: 'pro-water-flow', subject: 'lamp', subjects: ['lamp', 'lamps', 'lantern', 'lanterns', 'oil'], pattern: /\b(filled|fills|filling|refilled|refills|refilling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:lamps?|lanterns?)\b/i },
  { preset: 'pro-wood-creak', subject: 'bundle', subjects: ['bundle', 'bundles', 'boat', 'boats', 'ferry', 'rope', 'goat', 'cow'], pattern: /\b(tied|ties|tying|untied|unties|untying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bundles?|boats?|ferry|goats?|cows?)\b/i },
  { preset: 'pro-water-flow', subject: 'water', subjects: ['water', 'rainwater', 'vase', 'tank', 'bucket'], pattern: /\b(changed|changes|changing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?vase\s+water\b|\b(collected|collects|collecting|stored|stores|storing|saved|saves|saving)\s+(?:the\s+|a\s+)?(?:\w+\s+)?rainwater\b/i },
  { preset: 'pro-coin-drop', subject: 'change', subjects: ['change', 'coins', 'coin', 'counter', 'till'], pattern: /\b(gave|gives|giving|handed|hands|handing|returned|returns|returning)\s+(?:her\s+|him\s+|them\s+)?(?:the\s+)?change\b/i },
  { preset: 'pro-fire-crackle', subject: 'embers', subjects: ['ember', 'embers', 'coal', 'coals', 'fire', 'hearth'], pattern: /\b(blew|blows|blowing|fanned|fans|fanning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:embers?|coals?)\b/i },
  { preset: 'pro-water-flow', subject: 'fish', subjects: ['fish', 'chicken', 'meat', 'sink', 'basin'], pattern: /\b(defrosted|defrosts|defrosting|thawed|thaws|thawing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fish|chicken|meat)\b/i },
  { preset: 'pro-water-flow', subject: 'glass', subjects: ['glass', 'glasses', 'cup', 'cups', 'mug', 'mugs', 'sink', 'sinks', 'water'], pattern: /\b(rinsed|rinses|rinsing|filled|fills|filling|emptied|empties|emptying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:glass|glasses|cups?|mugs?|sinks?)\b/i },
  { preset: 'pro-marker-swipe', subject: 'mistake', subjects: ['mistake', 'mistakes', 'error', 'errors', 'notebook', 'page', 'eraser'], pattern: /\b(erased|erases|erasing|rubbed out|rubbing out)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:mistakes?|errors?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'groceries', subjects: ['groceries', 'vegetables', 'bag', 'bags', 'shop', 'market'], pattern: /\b(bagged|bags|bagging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:groceries|vegetables?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'vegetables', subjects: ['vegetables', 'groceries', 'bag', 'bags', 'basket'], pattern: /\b(packed|packs|packing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:vegetables?|groceries)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'flowers', subjects: ['flower', 'flowers', 'vase', 'bouquet'], pattern: /\b(arranged|arranges|arranging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?flowers?\b/i },
  { preset: 'pro-bike-bell', subject: 'bell', subjects: ['bell', 'bells', 'bus', 'stop'], pattern: /\b(pressed|presses|pressing|rang|rings|ringing)\s+(?:the\s+|a\s+)?(?:stop\s+)?bell\b/i },
  { preset: 'pro-wood-knock', subject: 'book', subjects: ['book', 'books', 'desk', 'table'], pattern: /\b(dropped|drops|dropping|thudded|thuds|thudding|slammed|slams|slamming)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?books?\b/i },
  { preset: 'pro-paper-shuffle', subject: 'letters', subjects: ['letter', 'letters', 'document', 'documents', 'paper', 'papers', 'form', 'forms', 'file', 'cabinet'], pattern: /\b(filed|files|filing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:letters?|documents?|papers?|forms?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'pages', subjects: ['page', 'pages', 'register', 'notebook', 'book'], pattern: /\b(counted|counts|counting|flipped|flips|flipping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:register\s+)?pages?\b/i },
  { preset: 'pro-wood-creak', subject: 'rope', subjects: ['rope', 'ropes', 'ferry', 'boat', 'jetty'], pattern: /\b(pulled|pulls|pulling|hauled|hauls|hauling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:ferry\s+)?ropes?\b/i },
  { preset: 'pro-wood-knock', subject: 'foot', subjects: ['foot', 'feet', 'finger', 'fingers', 'floor', 'table'], pattern: /\b(tapped|taps|tapping)\s+(?:her\s+|his\s+|their\s+|the\s+)?(?:foot|feet|fingers?)\b/i },
  { preset: 'pro-sand-drop', subject: 'dal', subjects: ['dal', 'curry', 'soup', 'food', 'salt', 'spice', 'spices'], pattern: /\b(seasoned|seasons|seasoning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:dal|curry|soup|food)\b/i },
  { preset: 'pro-oil-sizzle', subject: 'omelette', subjects: ['omelette', 'omelet', 'egg', 'eggs', 'pan'], pattern: /\b(folded|folds|folding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:omelettes?|omelets?)\b/i },
  // Near-object tellings of established classes stayed silent
  // (probe 2026-12-25: wiped the dusty shelves/windowsill/
  // cupboard doors/chair legs, drained the boiled potatoes/
  // soaked beans/chickpeas/sink/bathtub, latched/unlatched/
  // bolted the window, she braked hard/suddenly/for the goat,
  // irrigated/watered the field, flooded the paddy, channelled
  // water into the field, weeded the patch/garden, cleared the
  // weeds, steamed the fish/prawns, seasoned the chicken/fish
  // and squeezed the wet cloth/sponge were silent while wiped
  // table, drained rice, latched door, the bus braked, watered
  // plants, pulled weeds, steamed vegetables, seasoned dal and
  // wrung towel already sounded). Object lists are the guards:
  // wiping a memory, draining savings, latching onto an idea,
  // braking ambition, irrigating hopes, flooding a market with
  // goods, weeding out students, steaming with anger, seasoning
  // words and squeezing a hand or through a crowd earn none.
  // Established silence stays: folded laundry/bedsheet, hung
  // wet clothes, sowed seeds, collected eggs, clicked mouse,
  // squeezed lemon/orange, peeled potatoes, grated coconut,
  // milked cow, dug soil and blew out candle.
  { preset: 'pro-soft-slide', subject: 'shelves', subjects: ['shelf', 'shelves', 'windowsill', 'windowsills', 'cupboard', 'cupboards', 'chair', 'chairs', 'cloth'], pattern: /\b(wiped|wipes|wiping)\s+(?:down\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:shelves|shelf|windowsills?|cupboards?|chairs?)\b/i },
  { preset: 'pro-water-flow', subject: 'potatoes', subjects: ['potato', 'potatoes', 'bean', 'beans', 'chickpea', 'chickpeas', 'sink', 'sinks', 'bathtub', 'bathtubs', 'colander'], pattern: /\b(drained|drains|draining)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:potatoes?|beans?|chickpeas?|sinks?|bathtubs?)\b/i },
  { preset: 'pro-keys-jingle', subject: 'window', subjects: ['window', 'windows', 'latch', 'bolt'], pattern: /\b(latched|latches|latching|unlatched|unlatches|unlatching|bolted|bolts|bolting|unbolted|unbolts|unbolting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?windows?\b/i },
  { preset: 'pro-brake-squeal', subject: 'brake', subjects: ['brake', 'brakes', 'car', 'cars', 'bus', 'buses', 'scooter', 'scooters'], pattern: /\b(braked|braking|brakes)\s+(?:hard|sharply|suddenly|quickly)\b|\b(braked|braking)\s+(?:for|at)\s+(?:the|a|an)\b|\b(braked|braking)\s+to\s+a\s+(?:halt|stop)\b/i },
  { preset: 'pro-water-flow', subject: 'field', subjects: ['field', 'fields', 'crop', 'crops', 'paddy', 'water', 'stream', 'garden', 'plot', 'plots'], pattern: /\b(irrigated|irrigates|irrigating|watered|waters|watering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fields?|crops?|paddy|plots?)\b|\b(flooded|floods|flooding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:paddy|fields?|plots?)\b|\b(channelled|channeled|channelling|channeling|diverted|diverts|diverting|directed|directs|directing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:water|stream|river)\b[^.]*\b(?:fields?|paddy|crops?|channels?|plots?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'weeds', subjects: ['weed', 'weeds', 'garden', 'gardens', 'patch', 'field', 'fields', 'bed', 'beds'], pattern: /\b(weeded|weeds|weeding)\s+(?!out\b)(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:gardens?|patch|fields?|beds?|plots?)\b|\b(cleared|clears|clearing|pulled|pulls|pulling|removed|removes|removing)\s+(?:the\s+|a\s+)?(?:\w+\s+)?weeds\b/i },
  { preset: 'pro-cooking-steam', subject: 'fish', subjects: ['fish', 'chicken', 'prawn', 'prawns', 'shrimp', 'shrimps', 'crab', 'crabs', 'steam', 'pot', 'pots'], pattern: /\b(steamed|steams|steaming)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fish|chicken|prawns?|shrimps?|crabs?)\b/i },
  { preset: 'pro-sand-drop', subject: 'chicken', subjects: ['chicken', 'fish', 'meat', 'vegetable', 'vegetables', 'potato', 'potatoes', 'salt', 'spice', 'spices'], pattern: /\b(seasoned|seasons|seasoning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:chicken|fish|meat|vegetables?|potatoes?)\b/i },
  { preset: 'pro-water-flow', subject: 'cloth', subjects: ['cloth', 'towel', 'towels', 'clothes', 'shirt', 'shirts', 'sari', 'sponge', 'sponges', 'water', 'sink'], pattern: /\b(squeezed|squeezes|squeezing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cloth|towels?|clothes|shirts?|saris?|sponges?)\b/i },
  // Near-object tellings again (probe 2026-12-25, ~190 everyday
  // lines): roasted/grilled/fried brinjal, chopped/diced pumpkin,
  // crushed pepper, ground mustard, pounded rice, mashed banana,
  // poured curry, sprinkled coriander, dusted the television,
  // polished the mirror, cleaned the fan blades, shook the
  // doormat, drew the blinds, plugged in the kettle, unplugged
  // the iron, charged the torch, filled the bucket, closed the
  // lid of the pot, watered the saplings, sprayed the mango tree,
  // split the bamboo, rowed across the river, anchored the
  // boat and pulled
  // the rickshaw were silent while roasted aubergine, chopped
  // cabbage, crushed garlic, ground pepper, pounded chillies,
  // mashed potatoes, poured dal, sprinkled salt, dusted shelves,
  // polished table, cleaned ceiling fan, shook the mat, drew
  // curtains, plugged in the charger, unplugged the charger,
  // charged the phone, filled the kettle, put the lid on the pot,
  // watered seedlings, sprayed plants, split logs, rowed the
  // boat, the boat anchored and pulled the cart
  // already sounded. Object lists are the guards: roasting
  // critics, dicing with death, crushing hopes, grinding teeth,
  // mashing words, pouring her heart out, sprinkling kindness,
  // dusting off memories, polishing a performance, plugging a
  // leak, unplugging from work, charging him with theft, filling
  // her heart, closing the lid on a scandal, watering down a
  // story, spraying a crowd with words, splitting a bill, rowing with her
  // brother, anchoring a team and pulling strings earn none.
  // Established silence stays: grated coconut, peeled garlic,
  // squeezed lemon, garnished dish, emptied dustbin, sorted
  // laundry, sowed seeds, milked buffalo, dug soil, sharpened
  // sickle, posted letter bare, parked bicycle, harvested
  // paddy with a sickle and mended fishing net.
  { preset: 'pro-oil-sizzle', subject: 'brinjal', subjects: ['brinjal', 'brinjals', 'pumpkin', 'pumpkins', 'gourd', 'gourds', 'pan', 'tawa', 'oil', 'coals'], pattern: /\b(roasted|roasts|roasting|grilled|grills|grilling|fried|fries|frying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:brinjals?|pumpkins?|gourds?)\b/i },
  { preset: 'pro-wood-knock', subject: 'pumpkin', subjects: ['pumpkin', 'pumpkins', 'brinjal', 'brinjals', 'gourd', 'gourds', 'knife', 'board'], pattern: /\b(chopped|chops|chopping|sliced|slices|slicing|diced|dices|dicing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:brinjals?|pumpkins?|gourds?)\b/i },
  { preset: 'pro-wood-knock', subject: 'pepper', subjects: ['pepper', 'cardamom', 'clove', 'cloves', 'cumin', 'rice', 'millet', 'mortar', 'stone'], pattern: /\b(crushed|crushes|crushing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:pepper|cardamom|cloves?|cumin)\b|\b(pounded|pounds|pounding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:rice|millet)\b/i },
  { preset: 'pro-gristmill', subject: 'mustard', subjects: ['mustard', 'cumin', 'coriander', 'cardamom', 'mortar', 'stone', 'grinder'], pattern: /\b(ground|grinds|grinding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:mustard|cumin|coriander|cardamom)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'banana', subjects: ['banana', 'bananas', 'pumpkin', 'pumpkins', 'bowl', 'bowls', 'fork', 'masher'], pattern: /\b(mashed|mashes|mashing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bananas?|pumpkins?)\b/i },
  { preset: 'pro-water-flow', subject: 'curry', subjects: ['curry', 'gravy', 'rice', 'bowl', 'bowls', 'plate', 'plates', 'ladle'], pattern: /\b(poured|pours|pouring)\s+(?:the\s+|a\s+|her\s+|his\s+|out\s+the\s+)?(?:\w+\s+)?(?:curry|gravy)\b/i },
  { preset: 'pro-sand-drop', subject: 'coriander', subjects: ['coriander', 'herb', 'herbs', 'dal', 'curry', 'soup'], pattern: /\b(sprinkled|sprinkles|sprinkling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:coriander|herbs?)\b/i },
  { preset: 'pro-soft-slide', subject: 'television', subjects: ['television', 'televisions', 'tv', 'computer', 'computers', 'screen', 'cloth'], pattern: /\b(dusted|dusts|dusting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:televisions?|tv|computers?)\b/i },
  { preset: 'pro-soft-slide', subject: 'mirror', subjects: ['mirror', 'mirrors', 'glass', 'cloth'], pattern: /\b(polished|polishes|polishing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?mirrors?\b/i },
  { preset: 'pro-soft-slide', subject: 'fan', subjects: ['fan', 'fans', 'blade', 'blades', 'cloth'], pattern: /\b(cleaned|cleans|cleaning|wiped|wipes|wiping|dusted|dusts|dusting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?fan\s+blades?\b/i },
  { preset: 'pro-leaf-rustle', subject: 'doormat', subjects: ['doormat', 'doormats', 'mat', 'mats', 'door', 'dust'], pattern: /\b(shook|shakes|shaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?doormats?\b/i },
  { preset: 'pro-soft-slide', subject: 'blinds', subjects: ['blind', 'blinds', 'curtain', 'curtains', 'window', 'windows'], pattern: /\b(drew|draws|drawing|pulled|pulls|pulling|closed|closes|closing|opened|opens|opening)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?blinds?\b/i },
  { preset: 'pro-ui-toggle', subject: 'kettle', subjects: ['kettle', 'kettles', 'iron', 'irons', 'fan', 'fans', 'plug', 'socket'], pattern: /\b(plugged|plugs|plugging)\s+(?:in\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:kettles?|irons?|fans?)\b|\b(unplugged|unplugs|unplugging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:kettles?|irons?|fans?)\b/i },
  { preset: 'pro-charge-up', subject: 'torch', subjects: ['torch', 'torches', 'lantern', 'lanterns', 'battery', 'batteries'], pattern: /\b(charged|charges|charging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:torch(?:es)?|lanterns?)\b|\b(?:torch(?:es)?|lanterns?)\s+(?:\w+ly\s+)?(charged|charges|charging)\b/i },
  { preset: 'pro-water-flow', subject: 'bucket', subjects: ['bucket', 'buckets', 'pitcher', 'pitchers', 'jug', 'jugs', 'water', 'tap', 'well'], pattern: /\b(filled|fills|filling|refilled|refills|refilling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:buckets?|pitchers?|jugs?)\b(?!\s+with\s+(?:sand|soil|earth|stones?|gravel)\b)/i },
  { preset: 'pro-metal-clatter', subject: 'lid', subjects: ['lid', 'lids', 'pot', 'pots', 'pan', 'pans', 'jar', 'jars', 'kettle', 'kettles'], pattern: /\b(closed|closes|closing|shut|shuts|shutting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?lids?\b(?:\s+(?:of|on)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:pots?|pans?|jars?|boxes?|kettles?)\b|(?=\s*(?:\.|$)))/i },
  { preset: 'pro-water-flow', subject: 'saplings', subjects: ['sapling', 'saplings', 'seedling', 'seedlings', 'tree', 'trees', 'water', 'garden'], pattern: /\b(watered|waters|watering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?saplings?\b|\b(sprayed|sprays|spraying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?trees?\b/i },
  { preset: 'pro-wood-knock', subject: 'bamboo', subjects: ['bamboo', 'pole', 'poles', 'knife', 'axe'], pattern: /\b(split|splits|splitting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?bamboo\b/i },
  { preset: 'pro-water-flow', subject: 'river', subjects: ['river', 'rivers', 'lake', 'lakes', 'pond', 'ponds', 'boat', 'boats', 'oar', 'oars'], pattern: /\b(rowed|rows|rowing)\s+(?:across|over|down|up)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:rivers?|lakes?|ponds?)\b/i },
  { preset: 'pro-metal-clatter', subject: 'anchor', subjects: ['anchor', 'anchors', 'chain', 'chains', 'boat', 'boats', 'ferry'], pattern: /\b(anchored|anchors|anchoring)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:boats?|ferry|ships?)\b/i },
  { preset: 'pro-wood-creak', subject: 'rickshaw', subjects: ['rickshaw', 'rickshaws', 'wheel', 'wheels', 'road'], pattern: /\b(pulled|pulls|pulling|pushed|pushes|pushing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?rickshaws?\b/i },

  // Near-object tellings again (probe 2026-12-25): wiped the
  // dusty fan, wiped the fridge door, cleaned the washing
  // machine, rinsed the bucket, emptied the pitcher, filled
  // the pot, reheated the dal, cooked dal in the pressure
  // cooker, baked the cake, stacked the crates, hauled in
  // the net, fed the cattle, waded across the stream, water
  // overflowed from the tank, varnished the table, opened
  // the envelope, ripped the page and walked across the
  // bridge were silent while dusted the fan, cleaned the
  // fridge, rinsed the spinach, emptied the bucket into the
  // drain, filled the bucket, warmed the soup, the pressure
  // cooker hissed, baked the cake in the oven, stacked the
  // chairs, pulled the net from the water, fed the buffalo,
  // splashed through the puddles, the tank overflowed,
  // painted the door, opened the package, tore the page and
  // crossed the bridge already sounded. Object lists are
  // the guards: wiping a memory, rinsing savings, filling
  // her heart, reheating old arguments, baking a plan,
  // stacking the odds, hauling in praise, feeding hopes,
  // wading through paperwork, overflowing with joy,
  // varnishing the truth, opening her heart, ripping the
  // script and walking across the stage earn none.
  // Established silence stays: opened/closed the door,
  // window and gate, loaded the truck bare, cooked the
  // rice slowly, filled the bottle by hand, snow fell,
  // lightning flashed, ground the flour, squeezed oranges,
  // garnished the curry and emptied the dustbin.
  { preset: 'pro-soft-slide', subject: 'fan', subjects: ['fan', 'fans', 'television', 'televisions', 'tv', 'computer', 'computers', 'fridge', 'fridges', 'refrigerator', 'refrigerators', 'machine', 'cloth'], pattern: /\b(wiped|wipes|wiping|cleaned|cleans|cleaning|dusted|dusts|dusting)\s+(?:down\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fans?|televisions?|tv|computers?|fridges?(?:\s+doors?)?|refrigerators?(?:\s+doors?)?|washing\s+machines?)\b(?!\s+(?:memory|data|files?)\b)/i },
  { preset: 'pro-water-flow', subject: 'bucket', subjects: ['bucket', 'buckets', 'jug', 'jugs', 'bottle', 'bottles', 'pitcher', 'pitchers', 'pot', 'pots', 'pan', 'pans', 'kettle', 'kettles', 'water', 'tap'], pattern: /\b(rinsed|rinses|rinsing|emptied|empties|emptying)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:buckets?|jugs?|bottles?|pitchers?)\b|\b(filled|fills|filling|refilled|refills|refilling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:pots?|pans?|kettles?|bottles?)\b(?!\s+with\s+(?:sand|soil|earth|stones?|gravel|rice|grain)\b)(?!\s+by\s+hand\b)/i },
  { preset: 'pro-water-boil', subject: 'dal', subjects: ['dal', 'soup', 'curry', 'stew', 'pot', 'pots', 'pan', 'pans'], pattern: /\b(reheated|reheats|reheating)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:dal|soup|curry|stew)\b/i },
  { preset: 'pro-kettle-whistle', subject: 'cooker', subjects: ['cooker', 'cookers', 'pressure', 'dal', 'rice', 'curry'], pattern: /\b(cooked|cooks|cooking|steamed|steams|steaming|boiled|boils|boiling)\b[^.]*\bpressure\s+cookers?\b/i },
  { preset: 'pro-oven-tick', subject: 'cake', subjects: ['cake', 'cakes', 'bread', 'potato', 'potatoes', 'biscuit', 'biscuits', 'cookie', 'cookies', 'oven', 'ovens'], pattern: /\b(baked|bakes|baking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cakes?|bread|potatoes?|biscuits?|cookies?)\b(?!\s+in\s+the\s+sun\b)/i },
  { preset: 'pro-cardboard-hit', subject: 'crates', subjects: ['crate', 'crates', 'box', 'boxes', 'basket', 'baskets', 'sack', 'sacks'], pattern: /\b(stacked|stacks|stacking|piled|piles|piling)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:crates?|boxes?|baskets?|sacks?)\b/i },
  { preset: 'pro-water-splash', subject: 'net', subjects: ['net', 'nets', 'fish', 'river', 'boat', 'boats'], pattern: /\b(hauled|hauls|hauling|pulled|pulls|pulling)\s+(?:in\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:fishing\s+)?nets?\b/i },
  { preset: 'pro-sand-drop', subject: 'cattle', subjects: ['cattle', 'cow', 'cows', 'calf', 'calves', 'fodder', 'hay'], pattern: /\b(fed|feeds|feeding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cattle|cows?|calves)\b/i },
  { preset: 'pro-water-splash', subject: 'stream', subjects: ['stream', 'streams', 'river', 'rivers', 'pond', 'ponds', 'water'], pattern: /\b(waded|wades|wading)\s+(?:across|through|over|into)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:streams?|rivers?|ponds?|water)\b/i },
  { preset: 'pro-water-flow', subject: 'tank', subjects: ['tank', 'tanks', 'bucket', 'buckets', 'pond', 'ponds', 'lake', 'lakes', 'river', 'rivers', 'water'], pattern: /\bwater\s+(?:\w+ly\s+)?(overflowed|overflows|overflowing)\s+(?:from|out of)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:tanks?|buckets?|ponds?|lakes?|rivers?|pots?)\b|\b(?:ponds?|lakes?|rivers?)\s+(?:\w+ly\s+)?(overflowed|overflows|overflowing)\b/i },
  { preset: 'pro-soft-slide', subject: 'table', subjects: ['table', 'tables', 'door', 'doors', 'chair', 'chairs', 'wood', 'brush'], pattern: /\b(varnished|varnishes|varnishing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tables?|doors?|chairs?|wood)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'envelope', subjects: ['envelope', 'envelopes', 'letter', 'letters', 'parcel', 'parcels', 'package', 'packages', 'page', 'pages', 'paper'], pattern: /\b(opened|opens|opening)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:envelopes?|letters?|parcels?)\b|\b(tore|tears|tearing|ripped|rips|ripping)\s+(?:open\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:envelopes?|letters?|parcels?|packages?|pages?|paper)\b(?!\s+from\s+history\b)(?:\s+open\b)?/i },
  { preset: 'pro-footsteps', subject: 'bridge', subjects: ['bridge', 'bridges', 'river', 'wood'], pattern: /\b(walked|walks|walking|ran|runs|running)\s+(?:across|over)\s+(?:the\s+|a\s+)?(?:\w+\s+)?bridges?\b/i },
  // Near-object tellings again (probe 2026-12-25, ~190 everyday
  // lines): wiped the sink, cleaned the basin, wiped the tiles,
  // dusted the wardrobe, cleaned the cupboard, polished the
  // floor, washed the cooker, rinsed and emptied the kettle,
  // heated the rice, washed the trousers, pressed the trousers,
  // shook the towel, washed the horse, painted the picture,
  // erased the drawing, chained the gate, braked the car,
  // reversed the bus, charged the camera, folded the money,
  // the fire burned, the machine and bus rattled and shifted
  // the sofa were silent while wiped the counter, scrubbed the
  // sink, dusted the cabinet, polished the table, rinsed the
  // bucket, emptied the pitcher, reheated the rice, washed the
  // shirt, ironed the shirt, shook the blanket, washed the cow,
  // painted the picture on paper, erased the pencil mark,
  // chained the bicycle, braked the scooter, reversed the car,
  // charged the phone, folded the banknotes, the fire crackled,
  // the cart rattled and moved the sofa already sounded. Object
  // lists are the guards: wiping a memory, polishing a
  // performance, heating a debate, pressing a claim, shaking a
  // habit, painting a rosy picture, erasing a memory, chaining
  // a melody, braking growth, reversing a decision, charging
  // him with theft, folding a story, a fire in her voice and
  // shifting blame earn none. Established silence stays: peeled
  // potatoes, grated cheese, squeezed lemon, milked cow, sowed
  // rice, dug garden, hung shirt, brushed teeth, combed hair,
  // buttoned shirt, tied shoelaces, read newspaper, cooked
  // vegetables bare and lamp glowed.
  { preset: 'pro-soft-slide', subject: 'sink', subjects: ['sink', 'sinks', 'basin', 'basins', 'tile', 'tiles', 'wardrobe', 'wardrobes', 'cabinet', 'cabinets', 'cupboard', 'cupboards', 'floor', 'floors', 'cloth'], pattern: /\b(wiped|wipes|wiping|cleaned|cleans|cleaning|dusted|dusts|dusting)\s+(?:down\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:sinks?|basins?|tiles?|wardrobes?|cabinets?|cupboards?)\b|\b(polished|polishes|polishing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?floors?\b/i },
  { preset: 'pro-water-flow', subject: 'kettle', subjects: ['kettle', 'kettles', 'cooker', 'cookers', 'trousers', 'horse', 'horses', 'water', 'sink'], pattern: /\b(rinsed|rinses|rinsing|emptied|empties|emptying)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?kettles?\b|\b(washed|washes|washing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cookers?|trousers|horses?)\b/i },
  { preset: 'pro-water-boil', subject: 'rice', subjects: ['rice', 'dal', 'soup', 'curry', 'pot', 'pots', 'pan', 'pans'], pattern: /\b(heated|heats|heating|warmed|warms|warming)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?rice\b/i },
  { preset: 'pro-steam-iron', subject: 'trousers', subjects: ['trousers', 'shirt', 'shirts', 'sari', 'saris', 'kurta', 'kurtas', 'iron', 'board'], pattern: /\b(pressed|presses|pressing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:trousers|shirts?|saris?|kurtas?)\b(?!\s+(?:claim|case|point|charges?)\b)/i },
  { preset: 'pro-leaf-rustle', subject: 'towel', subjects: ['towel', 'towels', 'blanket', 'blankets', 'rug', 'rugs', 'dust'], pattern: /\b(shook|shakes|shaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?towels?\b/i },
  { preset: 'pro-soft-slide', subject: 'picture', subjects: ['picture', 'pictures', 'drawing', 'drawings', 'portrait', 'portraits', 'paper', 'canvas', 'brush'], pattern: /\b(painted|paints|painting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?!rosy\b)(?:\w+\s+)?(?:pictures?|drawings?|portraits?)\b/i },
  { preset: 'pro-marker-swipe', subject: 'drawing', subjects: ['drawing', 'drawings', 'sketch', 'sketches', 'pencil', 'eraser', 'paper'], pattern: /\b(erased|erases|erasing|rubbed|rubs|rubbing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:drawings?|sketches?)\b/i },
  { preset: 'pro-keys-jingle', subject: 'gate', subjects: ['gate', 'gates', 'chain', 'chains', 'lock', 'locks'], pattern: /\b(chained|chains|chaining|unchained|unchains|unchaining)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?gates?\b/i },
  { preset: 'pro-brake-squeal', subject: 'car', subjects: ['car', 'cars', 'bus', 'buses', 'truck', 'trucks', 'brake', 'brakes'], pattern: /\b(braked|brakes|braking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cars?|buses|trucks?)\b/i },
  { preset: 'pro-car-pass', subject: 'bus', subjects: ['bus', 'buses', 'car', 'cars', 'truck', 'trucks', 'van', 'vans'], pattern: /\b(reversed|reverses|reversing|backed|backs|backing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?bus(?:es)?\b/i },
  { preset: 'pro-charge-up', subject: 'camera', subjects: ['camera', 'cameras', 'phone', 'phones', 'laptop', 'laptops', 'battery', 'batteries'], pattern: /\b(charged|charges|charging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?cameras?\b/i },
  { preset: 'pro-paper-shuffle', subject: 'money', subjects: ['money', 'cash', 'banknote', 'banknotes', 'notes', 'wallet', 'purse'], pattern: /\b(folded|folds|folding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:money|cash)\b/i },
  { preset: 'pro-fire-crackle', subject: 'fire', subjects: ['fire', 'bonfire', 'hearth', 'fireplace', 'flame', 'flames'], pattern: /\b(?:fire|bonfire)\s+(?:\w+ly\s+)?(burned|burns|burning)\b/i },
  { preset: 'pro-metal-clatter', subject: 'machine', subjects: ['machine', 'machines', 'bus', 'buses', 'engine', 'engines'], pattern: /\b(?:machines?|buses)\s+(?:\w+ly\s+)?(rattled|rattles|rattling|clattered|clatters|clattering)\b/i },
  { preset: 'pro-wood-creak', subject: 'sofa', subjects: ['sofa', 'sofas', 'table', 'tables', 'desk', 'desks', 'floor'], pattern: /\b(shifted|shifts|shifting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:sofas?|tables?|desks?)\b/i },
  // Near-object tellings again (probe 2026-12-25, ~270 everyday
  // lines): wiped the tabletop and door handle, cleaned and
  // washed the lamp, washed the bucket and kettle, rinsed the
  // cooker, scrubbed the bucket, shook the curtain, painted
  // the chair, reversed the rickshaw, charged the speaker,
  // the stove and candle burned, the train rattled, shifted
  // the chair and bed, chopped the tomato, filled and emptied
  // the bowl, opened and closed the box, dragged the sack,
  // shook the bottle and jar, stirred the batter and sauce,
  // flipped the fish, shook and tapped the bell, swept the
  // cobwebs, cleaned the drain, the timer rang, the bottles
  // clinked, the bed creaked, the door and hinge squeaked,
  // rinsed the floor and lit the fire were silent while wiped
  // the counter, cleaned the fridge, washed the cooker,
  // rinsed the bucket, scrubbed the pot, shook the towel,
  // painted the door, reversed the bus, charged the camera,
  // the fire and flame burned, the bus rattled, shifted the
  // sofa, chopped the tomatoes, filled the glass, emptied
  // the pitcher, opened the tin, closed the jar, dragged
  // the chair, stirred the porridge, flipped the omelette,
  // rang and struck the bell, swept the kitchen, unclogged
  // the drain, the alarm rang, the glass clinked, the floor
  // and chair creaked, washed the floor and lit the bonfire
  // already sounded. Object lists are the guards: wiping a
  // memory, washing hands of blame, shaking a habit,
  // reversing a decision, charging him with theft, a fire
  // in her voice, shifting blame, filling her heart,
  // opening her heart, closing the deal, dragging her feet,
  // stirring trouble, flipping the script, sweeping away
  // worries, rinsing savings and lighting a fire under the
  // team earn none. Established silence stays: washed his
  // hands, tied the rope bare, tore the cloth, blew out the
  // candle, carried the lantern, churned the milk, winnowed
  // and threshed by hand, repaired the bicycle, tightened
  // the bolt and played the flute, guitar and harmonium.
  { preset: 'pro-soft-slide', subject: 'tabletop', subjects: ['tabletop', 'tabletops', 'table', 'tables', 'handle', 'handles', 'door', 'doors', 'lamp', 'lamps', 'cloth'], pattern: /\b(wiped|wipes|wiping|cleaned|cleans|cleaning|dusted|dusts|dusting)\s+(?:down\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tabletops?|door\s+handles?|lamps?)\b/i },
  { preset: 'pro-water-flow', subject: 'bucket', subjects: ['bucket', 'buckets', 'kettle', 'kettles', 'cooker', 'cookers', 'lamp', 'lamps', 'water', 'sink'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing|scrubbed|scrubs|scrubbing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:buckets?|kettles?|cookers?|lamps?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'curtain', subjects: ['curtain', 'curtains', 'window', 'windows', 'dust'], pattern: /\b(shook|shakes|shaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?curtains?\b/i },
  { preset: 'pro-soft-slide', subject: 'chair', subjects: ['chair', 'chairs', 'wood', 'brush'], pattern: /\b(painted|paints|painting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?chairs?\b/i },
  { preset: 'pro-car-pass', subject: 'rickshaw', subjects: ['rickshaw', 'rickshaws', 'auto', 'road'], pattern: /\b(reversed|reverses|reversing|backed|backs|backing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?rickshaws?\b/i },
  { preset: 'pro-charge-up', subject: 'speaker', subjects: ['speaker', 'speakers', 'battery', 'batteries'], pattern: /\b(charged|charges|charging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?speakers?\b|\bspeakers?\s+(?:\w+ly\s+)?(charged|charges|charging)\b/i },
  { preset: 'pro-fire-crackle', subject: 'stove', subjects: ['stove', 'stoves', 'candle', 'candles', 'flame', 'flames', 'hearth'], pattern: /\b(?:stoves?|candles?)\s+(?:\w+ly\s+)?(burned|burns|burning)\b/i },
  { preset: 'pro-train-roll', subject: 'train', subjects: ['train', 'trains', 'track', 'tracks'], pattern: /\btrains?\s+(?:\w+ly\s+)?(rattled|rattles|rattling|clattered|clatters|clattering)\b/i },
  { preset: 'pro-wood-creak', subject: 'chair', subjects: ['chair', 'chairs', 'bed', 'beds', 'bench', 'benches', 'floor'], pattern: /\b(shifted|shifts|shifting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:chairs?|beds?|benches)\b/i },
  { preset: 'pro-wood-knock', subject: 'tomato', subjects: ['tomato', 'tomatoes', 'knife', 'board'], pattern: /\b(chopped|chops|chopping|sliced|slices|slicing|diced|dices|dicing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?tomato\b/i },
  { preset: 'pro-water-flow', subject: 'bowl', subjects: ['bowl', 'bowls', 'water', 'tap', 'jug'], pattern: /\b(filled|fills|filling|refilled|refills|refilling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?bowls?\b(?!\s+with\s+(?:sand|soil|earth|stones?|gravel|rice|grain)\b)|\b(emptied|empties|emptying)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?bowls?\b/i },
  { preset: 'pro-cardboard-hit', subject: 'box', subjects: ['box', 'boxes', 'cardboard', 'crate', 'crates'], pattern: /\b(opened|opens|opening|closed|closes|closing|shut|shuts|shutting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?!cash\b)(?:\w+\s+)?box(?:es)?\b(?!\s+of\s+(?:memories|memory|dreams|hopes|secrets|thoughts)\b)/i },
  { preset: 'pro-soft-slide', subject: 'sack', subjects: ['sack', 'sacks', 'bag', 'bags', 'floor', 'ground'], pattern: /\b(dragged|drags|dragging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?sacks?\b/i },
  { preset: 'pro-water-flow', subject: 'bottle', subjects: ['bottle', 'bottles', 'jar', 'jars', 'water'], pattern: /\b(shook|shakes|shaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bottles?|jars?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'batter', subjects: ['batter', 'sauce', 'bowl', 'bowls', 'pan', 'pans', 'spoon'], pattern: /\b(stirred|stirs|stirring)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:batter|sauce)\b/i },
  { preset: 'pro-oil-sizzle', subject: 'fish', subjects: ['fish', 'pan', 'pans', 'tawa', 'oil'], pattern: /\b(flipped|flips|flipping|turned|turns|turning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?fish\b/i },
  { preset: 'pro-bike-bell', subject: 'bell', subjects: ['bell', 'bells'], pattern: /\b(shook|shakes|shaking|tapped|taps|tapping|beat|beats|beating)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?bells?\b/i },
  { preset: 'pro-broom-sweep', subject: 'cobwebs', subjects: ['cobweb', 'cobwebs', 'broom', 'corner', 'corners', 'ceiling'], pattern: /\b(swept|sweeps|sweeping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?cobwebs?\b/i },
  { preset: 'pro-water-flow', subject: 'drain', subjects: ['drain', 'drains', 'sink', 'sinks', 'pipe', 'pipes', 'water'], pattern: /\b(cleaned|cleans|cleaning|scrubbed|scrubs|scrubbing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?drains?\b/i },
  { preset: 'pro-alarm-ring', subject: 'timer', subjects: ['timer', 'timers', 'clock', 'oven', 'kitchen'], pattern: /\btimers?\s+(?:\w+ly\s+)?(rang|rings|ringing|buzzed|buzzes|buzzing|dinged|dings|dinging|beeped|beeps|beeping)\b/i },
  { preset: 'pro-glass-tap', subject: 'bottles', subjects: ['bottle', 'bottles', 'jar', 'jars', 'glass'], pattern: /\b(?:bottles?|jars?)\s+(?:\w+ly\s+)?(clinked|clinks|clinking|clattered|clatters|clattering|rattled|rattles|rattling)\b/i },
  { preset: 'pro-wood-creak', subject: 'bed', subjects: ['bed', 'beds', 'door', 'doors', 'hinge', 'hinges'], pattern: /\bbeds?\s+(?:\w+ly\s+)?(creaked|creaks|creaking|squeaked|squeaks|squeaking)\b|\b(?:doors?|hinges?)\s+(?:\w+ly\s+)?(squeaked|squeaks|squeaking)\b/i },
  { preset: 'pro-mop-slosh', subject: 'floor', subjects: ['floor', 'floors', 'tile', 'tiles', 'mop', 'bucket', 'water'], pattern: /\b(rinsed|rinses|rinsing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:floors?|tiles?)\b/i },
  { preset: 'pro-match-strike', subject: 'fire', subjects: ['fire', 'hearth', 'fireplace', 'match', 'matches'], pattern: /\b(lit|lights|lighting|lighted|made|makes|making|built|builds|building)\s+(?:the\s+|a\s+)?fire\b(?!\s+under\b)(?!\s+in\s+(?:her|his|their)\b)/i },
  // Near-object tellings again (probe 2026-12-25, ~290 everyday
  // lines): wiped and cleaned the countertop, wiped the worktop,
  // roasted and toasted the nuts, cashews and almonds, washed
  // the glass and tumbler, opened and closed the cupboard,
  // wardrobe and cabinet, locked and unlocked the drawer bare,
  // piled the books, plates and chairs, charged the watch,
  // earbuds and headphones, the wood crackled, the gate and
  // wheel squeaked, the dishes clinked and rattled, the bells
  // jingled and tinkled, drummed the table and desk, cleaned
  // the shelves, bookshelf, bicycle and bike, broke the egg
  // and walnut, wiped the car, windshield and dashboard,
  // polished the car and bonnet and filled, emptied, rinsed
  // and washed the tank were silent while wiped the counter
  // and tabletop, roasted the peanuts, washed the glasses and
  // mug, opened and closed the drawer, locked the cupboard
  // and cabinet bare, stacked the books, plates and chairs,
  // charged the phone, camera and speaker, the firewood and
  // logs crackled, the door and hinge squeaked, the plates
  // clinked, the bell jingled, drummed her fingers, dusted
  // the shelves, washed the bicycle, cracked the egg and
  // walnut, washed and polished the table and filled the
  // petrol tank already sounded. Object lists are the guards:
  // washing a glass ceiling, a cupboard of memories, a drawer
  // of secrets, wood crackling with tension, filling a tank
  // with sand and polishing a performance earn none.
  // Established silence stays: hung the shirt, grated and
  // peeled, buttoned the coat, tied the shoelaces, combed
  // hair, brushed teeth, parked and rode, whistled a tune,
  // threw, caught, kicked and bounced the ball, dug, sowed,
  // harvested, milked, herded, read and posted the letter
  // bare, blew out the lamp and candle, hens clucked, crow
  // cawed, sawed, sanded, wrapped and tied the parcel,
  // squeezed the lemon, grated and husked the coconut, sang
  // a song and played the piano.
  { preset: 'pro-soft-slide', subject: 'countertop', subjects: ['countertop', 'countertops', 'worktop', 'worktops', 'shelf', 'shelves', 'bookshelf', 'bookshelves', 'cloth'], pattern: /\b(wiped|wipes|wiping|cleaned|cleans|cleaning|dusted|dusts|dusting)\s+(?:down\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:countertops?|worktops?|shelves|shelf|bookshelves|bookshelf)\b/i },
  { preset: 'pro-soft-slide', subject: 'car', subjects: ['car', 'cars', 'windshield', 'windshields', 'dashboard', 'dashboards', 'bonnet', 'bonnets', 'cloth'], pattern: /\b(wiped|wipes|wiping|cleaned|cleans|cleaning|polished|polishes|polishing)\s+(?:down\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cars?|windshields?|dashboards?|bonnets?)\b/i },
  { preset: 'pro-oil-sizzle', subject: 'nuts', subjects: ['nut', 'nuts', 'cashew', 'cashews', 'almond', 'almonds', 'pan'], pattern: /\b(roasted|roasts|roasting|toasted|toasts|toasting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:nuts?|cashews?|almonds?)\b/i },
  { preset: 'pro-water-flow', subject: 'glass', subjects: ['glass', 'glasses', 'tumbler', 'tumblers', 'water', 'sink'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing|scrubbed|scrubs|scrubbing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:glass|tumblers?)\b(?!\s+ceiling\b)/i },
  { preset: 'pro-water-flow', subject: 'bicycle', subjects: ['bicycle', 'bicycles', 'bike', 'bikes', 'water'], pattern: /\b(cleaned|cleans|cleaning|washed|washes|washing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bicycles?|bikes?)\b/i },
  { preset: 'pro-water-flow', subject: 'tank', subjects: ['tank', 'tanks', 'water', 'petrol', 'diesel', 'fuel'], pattern: /\b(filled|fills|filling|refilled|refills|refilling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?tanks?\b(?!\s+with\s+(?:sand|soil|earth|stones?|gravel|rice|grain)\b)|\b(emptied|empties|emptying|rinsed|rinses|rinsing|washed|washes|washing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?tanks?\b/i },
  { preset: 'pro-wood-creak', subject: 'cupboard', subjects: ['cupboard', 'cupboards', 'wardrobe', 'wardrobes', 'cabinet', 'cabinets', 'door', 'doors'], pattern: /\b(opened|opens|opening|closed|closes|closing|shut|shuts|shutting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:cupboards?|wardrobes?|cabinets?)\b(?!\s+of\s+(?:memories|memory|dreams|hopes|secrets|thoughts)\b)/i },
  { preset: 'pro-keys-jingle', subject: 'drawer', subjects: ['drawer', 'drawers', 'lock', 'locks', 'key', 'keys'], pattern: /\b(locked|locks|locking|unlocked|unlocks|unlocking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?drawers?\b(?!\s+of\s+(?:memories|memory|dreams|hopes|secrets|thoughts)\b)/i },
  { preset: 'pro-paper-shuffle', subject: 'books', subjects: ['book', 'books', 'paper'], pattern: /\b(piled|piles|piling)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?books?\b/i },
  { preset: 'pro-ceramic-clink', subject: 'plates', subjects: ['plate', 'plates', 'dish', 'dishes', 'cupboard'], pattern: /\b(piled|piles|piling)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:plates?|dishes)\b/i },
  { preset: 'pro-wood-creak', subject: 'chairs', subjects: ['chair', 'chairs', 'floor'], pattern: /\b(piled|piles|piling)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?chairs?\b/i },
  { preset: 'pro-charge-up', subject: 'watch', subjects: ['watch', 'watches', 'earbud', 'earbuds', 'headphone', 'headphones', 'battery', 'batteries'], pattern: /\b(charged|charges|charging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:watch(?:es)?|earbuds?|headphones?)\b|\b(?:watch(?:es)?|earbuds?|headphones?)\s+(?:\w+ly\s+)?(charged|charges|charging)\b/i },
  { preset: 'pro-fire-crackle', subject: 'wood', subjects: ['wood', 'firewood', 'log', 'logs', 'hearth'], pattern: /\bwood\s+(?:\w+ly\s+)?(crackled|crackles|crackling|popped|pops|hissed|hisses)\b(?!\s+with\s+(?:tension|energy|excitement|anticipation)\b)/i },
  { preset: 'pro-wood-creak', subject: 'gate', subjects: ['gate', 'gates', 'wheel', 'wheels', 'hinge', 'hinges'], pattern: /\b(?:gates?|wheels?)\s+(?:\w+ly\s+)?(squeaked|squeaks|squeaking)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'dishes', subjects: ['dish', 'dishes', 'plate', 'plates', 'sink'], pattern: /\bdishes\s+(?:\w+ly\s+)?(clinked|clinks|clinking|rattled|rattles|rattling|clattered|clatters|clattering)\b/i },
  { preset: 'pro-bike-bell', subject: 'bells', subjects: ['bell', 'bells'], pattern: /\bbells\s+(?:\w+ly\s+)?(jingled|jingles|jingling|tinkled|tinkles|tinkling|jangled|jangles|jangling)\b/i },
  { preset: 'pro-wood-knock', subject: 'table', subjects: ['table', 'tables', 'desk', 'desks', 'finger', 'fingers'], pattern: /\b(drummed|drums|drumming)\s+(?:on\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tables?|desks?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'egg', subjects: ['egg', 'eggs', 'walnut', 'walnuts', 'bowl', 'bowls'], pattern: /\b(broke|breaks|breaking|cracked|cracks|cracking)\s+(?:open\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:eggs?|walnuts?)\b/i },
  // Near-object tellings again (probe 2026-12-25, ~330 everyday
  // lines): wiped the floor, bench, door, gate, railing, handle,
  // tap, kettle, pot, pan, bottle, jar, box, bag, phone and
  // keyboard, cleaned and dusted the chair and bench, washed
  // the fruit, apples, boat, wall and jug, washed the courtyard
  // bare, fried the bread, baked the fish, flipped the bread,
  // emptied the pot, filled and emptied the basin, opened the
  // lid and bag, closed the bag, locked and unlocked the box,
  // locked the bag, piled the clothes, unpacked the box, shook
  // the box and bag, knocked on the wall, drummed the box and
  // bucket, beat the table, the wheels clattered, the curtain
  // rustled and pushed and dragged the box and bag were silent
  // while wiped the chair, desk, countertop and door handle,
  // dusted the shelves, washed the vegetables, rice, car and
  // steps, fried the potatoes, baked the potatoes, flipped the
  // omelette and fish, filled the pot and jug, closed the lid,
  // locked the drawer and bicycle, piled the boxes, unpacked
  // the bag, shook the towel and bottle, knocked on the table,
  // drummed the table, the leaves rustled and pushed and
  // dragged the chair and sack already sounded. Object lists
  // are the guards: wiping a memory, cleaning a record, a box
  // of memories, beating the drum for reform and dragging her
  // feet earn none. Established silence stays: opened and
  // closed the door, window and gate, clicked the mouse,
  // tapped the phone, pressed the button bare, cooked the
  // rice, dal and curry bare, toasted the bread without a
  // toaster, grated and peeled, threw, caught and kicked the
  // ball, carried the bag and box and dropped the box.
  { preset: 'pro-soft-slide', subject: 'bench', subjects: ['bench', 'benches', 'chair', 'chairs', 'door', 'doors', 'gate', 'gates', 'railing', 'railings', 'handle', 'handles', 'tap', 'taps', 'kettle', 'kettles', 'pot', 'pots', 'pan', 'pans', 'bottle', 'bottles', 'jar', 'jars', 'box', 'boxes', 'bag', 'bags', 'phone', 'phones', 'keyboard', 'keyboards', 'floor', 'floors', 'cloth'], pattern: /\b(wiped|wipes|wiping|cleaned|cleans|cleaning|dusted|dusts|dusting|polished|polishes|polishing)\s+(?:down\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bench(?:es)?|chairs?|doors?|gates?|railings?|handles?|taps?|kettles?|pots?|pans?|bottles?|jars?|box(?:es)?|bags?|phones?|keyboards?)\b(?!\s+of\s+(?:memories|memory|dreams|hopes|secrets|thoughts)\b)|\b(wiped|wipes|wiping)\s+(?:down\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?floors?\b/i },
  { preset: 'pro-water-flow', subject: 'fruit', subjects: ['fruit', 'fruits', 'apple', 'apples', 'boat', 'boats', 'wall', 'walls', 'jug', 'jugs', 'water', 'sink'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing|scrubbed|scrubs|scrubbing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fruits?|apples?|boats?|walls?|jugs?)\b/i },
  { preset: 'pro-mop-slosh', subject: 'courtyard', subjects: ['courtyard', 'courtyards', 'floor', 'floors', 'mop', 'bucket', 'water'], pattern: /\b(washed|washes|washing|scrubbed|scrubs|scrubbing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?courtyards?\b(?![^.]*\bpressure\s+washers?\b)/i },
  { preset: 'pro-oil-sizzle', subject: 'bread', subjects: ['bread', 'pan', 'pans', 'tawa', 'oil'], pattern: /\b(fried|fries|frying|flipped|flips|flipping|turned|turns|turning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?bread\b/i },
  { preset: 'pro-oven-tick', subject: 'fish', subjects: ['fish', 'oven', 'ovens', 'tray', 'trays'], pattern: /\b(baked|bakes|baking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?fish\b(?!\s+in\s+the\s+sun\b)/i },
  { preset: 'pro-water-flow', subject: 'pot', subjects: ['pot', 'pots', 'basin', 'basins', 'water', 'sink'], pattern: /\b(emptied|empties|emptying)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:pots?|basins?)\b|\b(filled|fills|filling|refilled|refills|refilling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?basins?\b(?!\s+with\s+(?:sand|soil|earth|stones?|gravel|rice|grain)\b)/i },
  { preset: 'pro-metal-clatter', subject: 'lid', subjects: ['lid', 'lids', 'pot', 'pots', 'pan', 'pans'], pattern: /\b(opened|opens|opening|lifted|lifts|lifting|raised|raises|raising)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?lids?\b(?!\s+on\s+(?:the\s+)?(?:scandal|secret|truth)\b)/i },
  { preset: 'pro-leaf-rustle', subject: 'bag', subjects: ['bag', 'bags', 'cloth'], pattern: /\b(opened|opens|opening|closed|closes|closing|shut|shuts|shutting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?bags?\b/i },
  { preset: 'pro-keys-jingle', subject: 'box', subjects: ['box', 'boxes', 'bag', 'bags', 'lock', 'locks', 'key', 'keys'], pattern: /\b(locked|locks|locking|unlocked|unlocks|unlocking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:box(?:es)?|bags?)\b(?!\s+of\s+(?:memories|memory|dreams|hopes|secrets|thoughts)\b)/i },
  { preset: 'pro-leaf-rustle', subject: 'clothes', subjects: ['clothes', 'cloth', 'shirt', 'shirts'], pattern: /\b(piled|piles|piling)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?clothes\b/i },
  { preset: 'pro-cardboard-hit', subject: 'box', subjects: ['box', 'boxes', 'cardboard', 'crate', 'crates'], pattern: /\b(unpacked|unpacks|unpacking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?box(?:es)?\b(?!\s+of\s+(?:memories|memory|dreams|hopes|secrets|thoughts)\b)/i },
  { preset: 'pro-cardboard-hit', subject: 'box', subjects: ['box', 'boxes', 'cardboard'], pattern: /\b(shook|shakes|shaking|drummed|drums|drumming|pushed|pushes|pushing|dragged|drags|dragging)\s+(?:on\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?box(?:es)?\b(?!\s+of\s+(?:memories|memory|dreams|hopes|secrets|thoughts)\b)/i },
  { preset: 'pro-leaf-rustle', subject: 'bag', subjects: ['bag', 'bags', 'cloth', 'floor'], pattern: /\b(shook|shakes|shaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?bags?\b|\b(dragged|drags|dragging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?bags?\b/i },
  { preset: 'pro-wood-knock', subject: 'wall', subjects: ['wall', 'walls', 'table', 'tables', 'desk', 'desks', 'bucket', 'buckets'], pattern: /\b(knocked|knocks|knocking|rapped|raps|rapping)\s+(?:on\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?walls?\b|\b(beat|beats|beating)\s+(?:on\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tables?|desks?)\b|\b(drummed|drums|drumming)\s+(?:on\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?buckets?\b/i },
  { preset: 'pro-metal-clatter', subject: 'wheels', subjects: ['wheel', 'wheels', 'cart', 'carts', 'road'], pattern: /\bwheels\s+(?:\w+ly\s+)?(clattered|clatters|clattering|rattled|rattles|rattling)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'curtain', subjects: ['curtain', 'curtains', 'window', 'windows'], pattern: /\bcurtains?\s+(?:\w+ly\s+)?(rustled|rustles|rustling|fluttered|flutters|fluttering)\b/i },
  // Near-object tellings again (probe 2026-12-25, ~1,576 everyday
  // lines): wiped and cleaned the stool, sofa, monitor, radio and
  // signboard, dusted the screen, washed and rinsed the mangoes,
  // grapes, oranges, lemons, cucumber, beans, pumpkin, chicken,
  // meat and eggs, washed the basket, helmet, umbrella, cart,
  // truck, bus, net, tray, flask, pitcher, bottle and basin,
  // filled and emptied the flask, thermos, watering can, sprayer
  // and barrel, opened the suitcase, trunk, chest, locker, safe
  // and packet, locked the locker, safe, wardrobe and car,
  // piled and stacked the bags, stones, blankets, pillows, towels,
  // magazines, files, papers, bowls, cups, glasses, stools, tables
  // and clothes, shook the branch, ladder, gate, fence, table,
  // chair, bed, sari, keys and coins, charged the power bank,
  // drill, toothbrush, fan and lamp, roasted, grilled and fried
  // the sweet potato, yam, cauliflower, beans, okra, plantain,
  // papad, mutton, prawns and crab, baked the chicken and mutton,
  // boiled the corn, chicken, mutton, prawns, crab and fish,
  // steamed the corn, cauliflower, beans, okra and potatoes,
  // chopped, sliced and diced the beans, okra, radish, beetroot,
  // spinach, coriander, mint, coconut, banana, yam, sweet potato
  // and potato, crushed and pounded the peanuts and coconut,
  // ground the peanuts and sesame, mashed the sweet potato, yam
  // and potato, stirred the khichdi, sambar, rasam and gravy,
  // poured the sambar, rasam, batter, sauce, honey, syrup and
  // ghee, served the porridge, khichdi, sambar, rasam and juice,
  // swept the roof, road, lane, market, shop, bedroom, bathroom
  // and garden, scrubbed and cleaned the porch, veranda, balcony,
  // terrace, kitchen, bedroom, stairs, classroom, courtyard,
  // floor, steps, yard and garden, the ladder, table, windows,
  // roof, hinge, bed, swing and cart creaking, squeaking,
  // groaning, rattling and clattering, the chain and keys
  // jingling and tinkling, the pots and pans rattling and
  // clattering, the bells rattling and clinking, pushed, pulled,
  // dragged, shifted and moved the bed, cupboard, stool, wardrobe,
  // desk, bench, sofa, bag, sack, bucket, basket, suitcase, trunk,
  // box, stone and log, reversed the jeep, tractor and tempo,
  // braked the van, jeep, tractor, auto rickshaw, tempo, train,
  // bus and rickshaw, started the truck, van, jeep, tempo and
  // bus, lit the mosquito coil and lighter and the phone and lift
  // beeping were silent while the near tellings of every one of
  // those classes already sounded. Object lists are the guards:
  // wiping a memory, cleaning a record, a can of worms, a packet
  // of lies, sweeping the market with her gaze, charging the
  // atmosphere and starting the bus journey earn none. Established
  // silence stays: opened and closed the door, window, gate and
  // fridge, washed her hands, toasted the bread without a toaster,
  // cooked the rice bare, clicked the mouse, tapped the phone,
  // pressed the button bare, kicked the ball, dropped the box,
  // blew out the candle, combed her hair, buttoned the coat,
  // grated the coconut and peeled the potatoes.
  { preset: 'pro-soft-slide', subject: 'stool', subjects: ['stool', 'stools', 'sofa', 'sofas', 'monitor', 'monitors', 'radio', 'radios', 'signboard', 'signboards', 'cushion', 'cushions', 'mattress', 'mattresses', 'pillow', 'pillows', 'blanket', 'blankets', 'curtain', 'curtains', 'carpet', 'carpets', 'rug', 'rugs', 'mat', 'mats', 'screen', 'screens', 'cloth'], pattern: /\b(wiped|wipes|wiping|cleaned|cleans|cleaning|dusted|dusts|dusting)\s+(?:down\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:stools?|sofas?|monitors?|radios?|signboards?|cushions?|mattresses|pillows?|blankets?|curtains?|carpets?|rugs?|mats?|screens?)\b/i },
  { preset: 'pro-soft-slide', subject: 'stairs', subjects: ['stairs', 'porch', 'porches', 'veranda', 'verandas', 'balcony', 'balconies', 'roof', 'roofs', 'fence', 'fences', 'pole', 'poles', 'cloth'], pattern: /\b(wiped|wipes|wiping|dusted|dusts|dusting)\s+(?:down\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:stairs|porches|porch|verandas?|balcon(?:y|ies)|roofs?|fences?|poles?)\b/i },
  { preset: 'pro-water-flow', subject: 'mangoes', subjects: ['mango', 'mangoes', 'banana', 'bananas', 'grape', 'grapes', 'orange', 'oranges', 'lemon', 'lemons', 'cucumber', 'cucumbers', 'bean', 'beans', 'pumpkin', 'pumpkins', 'chicken', 'meat', 'egg', 'eggs', 'spectacles', 'water', 'sink'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:mangos?|mangoes|bananas?|grapes|oranges?|lemons?|cucumbers?|beans|pumpkins?|chickens?|meat|eggs|spectacles)\b/i },
  { preset: 'pro-water-flow', subject: 'basket', subjects: ['basket', 'baskets', 'helmet', 'helmets', 'umbrella', 'umbrellas', 'cart', 'carts', 'truck', 'trucks', 'bus', 'buses', 'net', 'nets', 'tray', 'trays', 'flask', 'flasks', 'pitcher', 'pitchers', 'bottle', 'bottles', 'basin', 'basins', 'sack', 'sacks', 'rug', 'rugs', 'carpet', 'carpets', 'sandal', 'sandals', 'boot', 'boots', 'glass', 'glasses', 'water', 'sink'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing|scrubbed|scrubs|scrubbing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:baskets?|helmets?|umbrellas?|carts?|trucks?|bus(?:es)?|nets?|trays?|flasks?|pitchers?|bottles?|basins?|sacks?|rugs?|carpets?|sandals|boots|glasses)\b/i },
  { preset: 'pro-water-flow', subject: 'flask', subjects: ['flask', 'flasks', 'thermos', 'watering', 'can', 'cans', 'sprayer', 'sprayers', 'barrel', 'barrels', 'jar', 'jars', 'tin', 'tins', 'water', 'sink'], pattern: /\b(filled|fills|filling|refilled|refills|refilling|emptied|empties|emptying)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:flasks?|thermos(?:es)?|watering\s+cans?|sprayers?|barrels?)\b(?!\s+with\s+(?:sand|soil|earth|stones?|gravel|rice|grain)\b)|\b(washed|washes|washing|rinsed|rinses|rinsing|scrubbed|scrubs|scrubbing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:jars?|cans?|tins?|barrels?|thermos(?:es)?|watering\s+cans?|sprayers?)\b/i },
  { preset: 'pro-metal-clatter', subject: 'suitcase', subjects: ['suitcase', 'suitcases', 'trunk', 'trunks', 'chest', 'chests', 'locker', 'lockers', 'safe', 'safes'], pattern: /\b(opened|opens|opening|closed|closes|closing|shut|shuts|shutting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:suitcases?|trunks?|chests?|lockers?|safes?)\b(?!\s+of\s+(?:worms|memories|memory|dreams|hopes|secrets|thoughts)\b)/i },
  { preset: 'pro-paper-shuffle', subject: 'packet', subjects: ['packet', 'packets', 'paper'], pattern: /\b(opened|opens|opening|tore|tears|tearing|ripped|rips|ripping)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?packets?\b(?!\s+of\s+(?:lies|memories|memory|dreams|hopes|secrets|thoughts)\b)/i },
  { preset: 'pro-keys-jingle', subject: 'locker', subjects: ['locker', 'lockers', 'safe', 'safes', 'wardrobe', 'wardrobes', 'car', 'cars', 'lock', 'locks', 'key', 'keys'], pattern: /\b(locked|locks|locking|unlocked|unlocks|unlocking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:lockers?|safes?|wardrobes?|cars?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'bags', subjects: ['bag', 'bags', 'blanket', 'blankets', 'pillow', 'pillows', 'towel', 'towels', 'straw', 'hay', 'clothes', 'cloth'], pattern: /\b(piled|piles|piling|stacked|stacks|stacking)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bags?|blankets?|pillows?|towels?|straw|hay|clothes)\b/i },
  { preset: 'pro-stone-hit', subject: 'stones', subjects: ['stone', 'stones', 'rock', 'rocks'], pattern: /\b(piled|piles|piling|stacked|stacks|stacking)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:stones?|rocks?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'magazines', subjects: ['magazine', 'magazines', 'file', 'files', 'paper', 'papers', 'newspaper', 'newspapers'], pattern: /\b(piled|piles|piling)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:magazines?|files?|papers?|newspapers?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'bowls', subjects: ['bowl', 'bowls', 'cup', 'cups', 'glass', 'glasses', 'cupboard'], pattern: /\b(piled|piles|piling)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bowls?|cups?|glasses)\b/i },
  { preset: 'pro-wood-creak', subject: 'stools', subjects: ['stool', 'stools', 'table', 'tables', 'floor'], pattern: /\b(piled|piles|piling|stacked|stacks|stacking)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:stools?|tables?)\b/i },
  { preset: 'pro-leaf-rustle', subject: 'branch', subjects: ['branch', 'branches', 'tree', 'trees', 'sari', 'saris', 'cloth'], pattern: /\b(shook|shakes|shaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:branch|saris?)\b/i },
  { preset: 'pro-wood-creak', subject: 'ladder', subjects: ['ladder', 'ladders', 'gate', 'gates', 'fence', 'fences', 'table', 'tables', 'chair', 'chairs', 'bed', 'beds'], pattern: /\b(shook|shakes|shaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:ladders?|gates?|fences?|tables?|chairs?|beds?)\b/i },
  { preset: 'pro-keys-jingle', subject: 'keys', subjects: ['key', 'keys', 'lock', 'locks'], pattern: /\b(shook|shakes|shaking|jangled|jangles|jangling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?keys\b/i },
  { preset: 'pro-coin-drop', subject: 'coins', subjects: ['coin', 'coins', 'money'], pattern: /\b(shook|shakes|shaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?coins\b/i },
  { preset: 'pro-charge-up', subject: 'power', subjects: ['power', 'bank', 'drill', 'drills', 'toothbrush', 'toothbrushes', 'fan', 'fans', 'lamp', 'lamps', 'battery', 'batteries'], pattern: /\b(charged|charges|charging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:power\s+banks?|drills?|toothbrush(?:es)?|fans?|lamps?)\b|\b(?:power\s+banks?|drills?|toothbrush(?:es)?|fans?|lamps?)\s+(?:\w+ly\s+)?(charged|charges|charging)\b/i },
  { preset: 'pro-oil-sizzle', subject: 'okra', subjects: ['okra', 'yam', 'yams', 'cauliflower', 'cauliflowers', 'cabbage', 'cabbages', 'bean', 'beans', 'plantain', 'plantains', 'chestnut', 'chestnuts', 'walnut', 'walnuts', 'papad', 'papads', 'samosa', 'samosas', 'cutlet', 'cutlets', 'pancake', 'pancakes', 'idli', 'idlis', 'momos', 'vegetable', 'vegetables', 'mutton', 'prawn', 'prawns', 'crab', 'crabs', 'peanut', 'peanuts', 'corn', 'pan', 'pans', 'tawa', 'oil'], pattern: /\b(roasted|roasts|roasting|grilled|grills|grilling|fried|fries|frying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:sweet\s+potato(?:es)?|yams?|cauliflowers?|cabbages?|beans|okra|plantains?|chestnuts?|walnuts?|papads?|samosas?|cutlets?|pancakes?|idlis?|momos|vegetables|mutton|prawns?|crabs?|peanuts|corn)\b/i },
  { preset: 'pro-oven-tick', subject: 'chicken', subjects: ['chicken', 'mutton', 'yam', 'yams', 'cauliflower', 'cauliflowers', 'cabbage', 'cabbages', 'bean', 'beans', 'okra', 'plantain', 'plantains', 'prawn', 'prawns', 'crab', 'crabs', 'corn', 'chestnut', 'chestnuts', 'walnut', 'walnuts', 'oven', 'ovens', 'tray', 'trays'], pattern: /\b(baked|bakes|baking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:sweet\s+potato(?:es)?|yams?|cauliflowers?|cabbages?|beans|okra|plantains?|chickens?|mutton|prawns?|crabs?|corn|chestnuts?|walnuts?)\b(?!\s+in\s+the\s+sun\b)/i },
  { preset: 'pro-water-boil', subject: 'corn', subjects: ['corn', 'yam', 'yams', 'cauliflower', 'cauliflowers', 'cabbage', 'cabbages', 'okra', 'plantain', 'plantains', 'chicken', 'mutton', 'prawn', 'prawns', 'crab', 'crabs', 'fish', 'peanut', 'peanuts', 'pot', 'pots', 'water'], pattern: /\b(boiled|boils|boiling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:corn|sweet\s+potato(?:es)?|yams?|cauliflowers?|cabbages?|okra|plantains?|chickens?|mutton|prawns?|crabs?|fish|peanuts)\b/i },
  { preset: 'pro-cooking-steam', subject: 'corn', subjects: ['corn', 'yam', 'yams', 'cauliflower', 'cauliflowers', 'cabbage', 'cabbages', 'bean', 'beans', 'okra', 'plantain', 'plantains', 'potato', 'potatoes', 'steam', 'pot', 'pots'], pattern: /\b(steamed|steams|steaming)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:corn|sweet\s+potato(?:es)?|yams?|cauliflowers?|cabbages?|beans|okra|plantains?|potatoes)\b/i },
  { preset: 'pro-wood-knock', subject: 'knife', subjects: ['knife', 'knives', 'bean', 'beans', 'okra', 'radish', 'radishes', 'beetroot', 'beetroots', 'spinach', 'coriander', 'mint', 'coconut', 'coconuts', 'banana', 'bananas', 'yam', 'yams', 'potato', 'potatoes', 'cabbage', 'cabbages', 'cauliflower', 'cauliflowers', 'board'], pattern: /\b(chopped|chops|chopping|sliced|slices|slicing|diced|dices|dicing|minced|minces|mincing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:beans|okra|radish(?:es)?|beetroots?|spinach|coriander|mint|coconuts?|bananas?|yams?|sweet\s+potato(?:es)?|potato(?:es)?|cabbages?|cauliflowers?)\b/i },
  { preset: 'pro-wood-knock', subject: 'mortar', subjects: ['mortar', 'peanut', 'peanuts', 'coconut', 'coconuts', 'stone'], pattern: /\b(crushed|crushes|crushing|pounded|pounds|pounding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:peanuts|coconuts?)\b/i },
  { preset: 'pro-gristmill', subject: 'peanuts', subjects: ['peanut', 'peanuts', 'sesame', 'stone', 'mortar'], pattern: /\b(ground|grinds|grinding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:peanuts|sesame)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'potato', subjects: ['potato', 'potatoes', 'yam', 'yams', 'bowl', 'bowls'], pattern: /\b(mashed|mashes|mashing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:sweet\s+potato(?:es)?|yams?|potato(?:es)?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'khichdi', subjects: ['khichdi', 'sambar', 'rasam', 'gravy', 'porridge', 'juice', 'pot', 'pots', 'spoon'], pattern: /\b(stirred|stirs|stirring)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:khichdi|sambar|rasam|gravy)\b|\b(served|serves|serving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:porridge|khichdi|sambar|rasam|juice)\b/i },
  { preset: 'pro-water-flow', subject: 'sambar', subjects: ['sambar', 'rasam', 'batter', 'sauce', 'honey', 'syrup', 'ghee', 'bowl', 'bowls', 'jug', 'jugs'], pattern: /\b(poured|pours|pouring|ladled|ladles|ladling)\s+(?:the\s+|a\s+|her\s+|his\s+|out\s+the\s+)?(?:\w+\s+)?(?:sambar|rasam|batter|sauce|honey|syrup|ghee)\b(?!\s+of\b)/i },
  { preset: 'pro-broom-sweep', subject: 'roof', subjects: ['roof', 'roofs', 'road', 'roads', 'lane', 'lanes', 'market', 'markets', 'shop', 'shops', 'bedroom', 'bedrooms', 'bathroom', 'bathrooms', 'garden', 'gardens', 'broom', 'brooms'], pattern: /\b(swept|sweeps|sweeping)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:roofs?|roads?|lanes?|markets?|shops?|bedrooms?|bathrooms?|gardens?)\b(?![^.]*\b(?:gaze|eyes|glance)\b)/i },
  { preset: 'pro-mop-slosh', subject: 'porch', subjects: ['porch', 'porches', 'veranda', 'verandas', 'balcony', 'balconies', 'terrace', 'terraces', 'kitchen', 'kitchens', 'bedroom', 'bedrooms', 'stairs', 'classroom', 'classrooms', 'courtyard', 'courtyards', 'floor', 'floors', 'steps', 'yard', 'yards', 'garden', 'gardens', 'mop', 'bucket', 'water'], pattern: /\b(scrubbed|scrubs|scrubbing|cleaned|cleans|cleaning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:porches|porch|verandas?|balcon(?:y|ies)|terraces?|kitchens?|bedrooms?|stairs|classrooms?|courtyards?|floors?|steps|yards?|gardens?)\b(?!\s+counters?\b)/i },
  { preset: 'pro-wood-creak', subject: 'ladder', subjects: ['ladder', 'ladders', 'table', 'tables', 'window', 'windows', 'roof', 'roofs', 'hinge', 'hinges', 'bed', 'beds', 'swing', 'swings', 'cart', 'carts', 'bus', 'buses', 'train', 'trains', 'machine', 'machines'], pattern: /\b(?:ladders?|tables?|windows?|roofs?|hinges?|beds?|swings?|carts?)\s+(?:\w+ly\s+)?(creaked|creaks|creaking|squeaked|squeaks|squeaking|groaned|groans|groaning|rattled|rattles|rattling|clattered|clatters|clattering)\b|\b(?:bus(?:es)?|trains?|machines?)\s+(?:\w+ly\s+)?(creaked|creaks|creaking|squeaked|squeaks|squeaking|groaned|groans|groaning)\b/i },
  { preset: 'pro-metal-clatter', subject: 'chain', subjects: ['chain', 'chains', 'key', 'keys', 'pot', 'pots', 'pan', 'pans', 'gate', 'gates', 'door', 'doors', 'hinge', 'hinges', 'bed', 'beds'], pattern: /\bchains?\s+(?:\w+ly\s+)?(jingled|jingles|jingling|tinkled|tinkles|tinkling|clanked|clanks|clanking)\b|\bkeys\s+(?:\w+ly\s+)?(clattered|clatters|clattering|tinkled|tinkles|tinkling)\b|\b(?:pots?|pans?)\s+(?:\w+ly\s+)?(rattled|rattles|rattling|clinked|clinks|clinking|clattered|clatters|clattering|jingled|jingles|jingling)\b|\b(?:gates?|doors?|hinges?|beds?)\s+(?:\w+ly\s+)?(clattered|clatters|clattering)\b/i },
  { preset: 'pro-bike-bell', subject: 'bells', subjects: ['bell', 'bells'], pattern: /\bbells\s+(?:\w+ly\s+)?(rattled|rattles|rattling|clinked|clinks|clinking|clattered|clatters|clattering)\b/i },
  { preset: 'pro-wood-creak', subject: 'bed', subjects: ['bed', 'beds', 'cupboard', 'cupboards', 'stool', 'stools', 'wardrobe', 'wardrobes', 'desk', 'desks', 'bench', 'benches', 'sofa', 'sofas', 'basket', 'baskets', 'suitcase', 'suitcases', 'trunk', 'trunks', 'floor'], pattern: /\b(pushed|pushes|pushing|pulled|pulls|pulling|dragged|drags|dragging|shifted|shifts|shifting|moved|moves|moving)\s+(?:the\s+|a\s+|her\s+|his\s+|their\s+)?(?:\w+\s+)?(?:beds?|cupboards?|stools?|wardrobes?|desks?|bench(?:es)?|sofas?|baskets?|suitcases?|trunks?)\b/i },
  { preset: 'pro-soft-slide', subject: 'bag', subjects: ['bag', 'bags', 'sack', 'sacks', 'floor'], pattern: /\b(pushed|pushes|pushing|pulled|pulls|pulling|shifted|shifts|shifting|moved|moves|moving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bags?|sacks?)\b/i },
  { preset: 'pro-metal-clatter', subject: 'bucket', subjects: ['bucket', 'buckets', 'floor'], pattern: /\b(pushed|pushes|pushing|pulled|pulls|pulling|dragged|drags|dragging|shifted|shifts|shifting|moved|moves|moving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?buckets?\b/i },
  { preset: 'pro-cardboard-hit', subject: 'box', subjects: ['box', 'boxes', 'cardboard', 'floor'], pattern: /\b(pulled|pulls|pulling|shifted|shifts|shifting|moved|moves|moving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?box(?:es)?\b(?!\s+of\s+(?:memories|memory|dreams|hopes|secrets|thoughts)\b)/i },
  { preset: 'pro-stone-hit', subject: 'stone', subjects: ['stone', 'stones', 'rock', 'rocks', 'ground'], pattern: /\b(pushed|pushes|pushing|pulled|pulls|pulling|dragged|drags|dragging|shifted|shifts|shifting|moved|moves|moving|lifted|lifts|lifting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:stones?|rocks?)\b/i },
  { preset: 'pro-wood-knock', subject: 'log', subjects: ['log', 'logs', 'firewood', 'wood', 'ground'], pattern: /\b(pushed|pushes|pushing|pulled|pulls|pulling|dragged|drags|dragging|shifted|shifts|shifting|moved|moves|moving|lifted|lifts|lifting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:logs?|firewood)\b/i },
  { preset: 'pro-car-pass', subject: 'jeep', subjects: ['jeep', 'jeeps', 'tractor', 'tractors', 'tempo', 'tempos'], pattern: /\b(reversed|reverses|reversing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:jeeps?|tractors?|tempos?)\b/i },
  { preset: 'pro-brake-squeal', subject: 'van', subjects: ['van', 'vans', 'jeep', 'jeeps', 'tractor', 'tractors', 'rickshaw', 'rickshaws', 'tempo', 'tempos', 'train', 'trains', 'bus', 'buses', 'brake', 'brakes'], pattern: /\b(braked|brakes|braking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:vans?|jeeps?|tractors?|auto\s+rickshaws?|rickshaws?|tempos?|trains?|bus(?:es)?)\b/i },
  { preset: 'pro-motor-start', subject: 'truck', subjects: ['truck', 'trucks', 'van', 'vans', 'jeep', 'jeeps', 'tempo', 'tempos', 'bus', 'buses', 'engine'], pattern: /\b(started|starts|starting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:trucks?|vans?|jeeps?|tempos?|bus(?:es)?)\b(?!\s+(?:journey|trip|route|service)\b)/i },
  { preset: 'pro-match-strike', subject: 'coil', subjects: ['coil', 'coils', 'lighter', 'lighters', 'match', 'matches'], pattern: /\b(lit|lights|lighting|lighted)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+){0,2}?(?:mosquito\s+coils?|lighters?)\b/i },
  { preset: 'pro-ui-confirm', subject: 'phone', subjects: ['phone', 'phones', 'lift', 'lifts', 'elevator', 'elevators'], pattern: /\b(?:phones?|lifts?|elevators?)\s+(?:\w+ly\s+)?(beeped|beeps|beeping)\b/i },
  // Near-object tellings of established classes still silent
  // (probe 2026-12-25, ~600 everyday lines): flushed the
  // commode and urinal, switched the computer and printer on
  // and off, unplugged the television, computer, printer,
  // fridge and radio, answered and picked up the telephone
  // and mobile, the mobile and cellphone ringing, charged the
  // radio, shaver and trimmer, typed the application, form,
  // certificate, document and address, scanned the ticket and
  // card, filed the report and certificate, sorted the clothes
  // and books, arranged the shelves, counted the tickets and
  // books, packed the clothes, books, lunch, gifts, toys and
  // medicines, delivered the milk, groceries and medicines,
  // sealed the packet and parcel, taped the parcel (not by
  // hand, which stays silent), poster,
  // packet and envelope, glued the paper, envelope, card and
  // photo, nailed the signboard, pasted the label, hung the
  // poster, notice, calendar, garland and wreath, stirred the
  // lemonade, milk and cocoa, poured the buttermilk and
  // vinegar, served the bread, fish, sweets and chicken, fried
  // the mushrooms and papaya, baked the pumpkin, boiled the
  // peas, sliced the papaya, diced the mushrooms, pounded the
  // turmeric, washed the uniform, dress and frock, wiped the
  // spectacles, glasses, shoes, boots, helmet, bucket and mug,
  // dusted the walls, folded the map, untied the sack, filled and emptied the teapot,
  // drum, canister and jar, shook the sack, swept the
  // corridor, hallway, platform, pavement, footpath, bridge,
  // jetty, warehouse, storeroom, office and temple, the chair,
  // stool, bench, desk and cupboard squeaking, pushed and
  // moved the fridge, moved the lamp, plant and pot, braked and started the lorry,
  // rowed the canoe, lit the torch and diya, pruned the tree
  // and plants, fed the horse, plucked the herbs, chillies
  // and tomatoes, painted the boat, room and house,
  // whitewashed the room, plastered the floor and ceiling,
  // gathered the dust, the buzzer sounding, inflated the
  // tyre, climbed the roof and ran across the field were
  // silent while the near tellings of every one of those
  // classes already sounded. Object lists are the guards:
  // charging the atmosphere, sealing a fate, taping a
  // conversation, gluing her eyes, serving a sentence,
  // sweeping the platform with her gaze, counting the
  // students, measuring the land and inflating the balloon
  // earn none. Established silence stays: hung the clothes
  // and towel, mended the shirt, dug the pit and hole, blew
  // the conch, played the harmonium, guitar and flute, beat
  // the dholak, posted the letter bare, warmed the bread
  // bare, carried the bag, box and books, tied and untied
  // the knot and opened and
  // closed the door, window, gate and fridge.
  { preset: 'pro-toilet-flush', subject: 'commode', subjects: ['commode', 'commodes', 'urinal', 'urinals', 'toilet', 'toilets'], pattern: /\b(flushed|flushes|flushing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:commodes?|urinals?)\b/i },
  { preset: 'pro-ui-toggle', subject: 'computer', subjects: ['computer', 'computers', 'printer', 'printers', 'television', 'televisions', 'tv', 'fridge', 'fridges', 'radio', 'radios', 'telephone', 'telephones', 'mobile', 'mobiles', 'cellphone', 'cellphones', 'plug', 'switch'], pattern: /\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:on|off)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:computers?|printers?)\b|\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:computers?|printers?)\s+(?:on|off)\b|\b(plugged|plugs|plugging|unplugged|unplugs|unplugging)\s+(?:in\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:televisions?|tv|computers?|printers?|fridges?|refrigerators?|radios?)\b|\b(answered|answers|answering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:telephones?|mobiles?|cellphones?)\b|\b(picked|picks|picking)\s+up\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:telephones?|mobiles?|cellphones?)\b/i },
  { preset: 'pro-phone-ring', subject: 'mobile', subjects: ['mobile', 'mobiles', 'cellphone', 'cellphones', 'phone', 'phones'], pattern: /\b(?:mobiles?|cellphones?)\s+(?:\w+ly\s+)?(rang|rings|ringing|buzzed|buzzes|buzzing)\b/i },
  { preset: 'pro-charge-up', subject: 'radio', subjects: ['radio', 'radios', 'shaver', 'shavers', 'trimmer', 'trimmers', 'battery', 'batteries'], pattern: /\b(charged|charges|charging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:radios?|shavers?|trimmers?)\b|\b(?:radios?|shavers?|trimmers?)\s+(?:\w+ly\s+)?(charged|charges|charging)\b/i },
  { preset: 'pro-typewriter-clack', subject: 'application', subjects: ['application', 'applications', 'form', 'forms', 'certificate', 'certificates', 'document', 'documents', 'address', 'addresses', 'keyboard', 'typewriter'], pattern: /\b(typed|types|typing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:applications?|forms?|certificates?|documents?|address(?:es)?)\b/i },
  { preset: 'pro-machine-beep', subject: 'ticket', subjects: ['ticket', 'tickets', 'card', 'cards'], pattern: /\b(scanned|scans|scanning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tickets?|cards?)\b/i },
  { preset: 'pro-paper-shuffle', subject: 'report', subjects: ['report', 'reports', 'certificate', 'certificates', 'book', 'books', 'ticket', 'tickets', 'medicine', 'medicines', 'paper', 'papers'], pattern: /\b(filed|files|filing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:reports?|certificates?)\b|\b(sorted|sorts|sorting|counted|counts|counting|packed|packs|packing)\s+(?:the\s+|a\s+|her\s+|his\s+|up\s+the\s+)?(?:\w+\s+)?(?:books|tickets|medicines)\b|\b(delivered|delivers|delivering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?medicines\b|\b(folded|folds|folding)\s+(?:the\s+|a\s+|her\s+|his\s+|up\s+the\s+)?(?:\w+\s+)?maps?\b/i },
  { preset: 'pro-leaf-rustle', subject: 'clothes', subjects: ['clothes', 'cloth', 'gift', 'gifts', 'groceries', 'grocery', 'bag', 'bags', 'sack', 'sacks', 'garland', 'garlands', 'wreath', 'wreaths'], pattern: /\b(sorted|sorts|sorting|packed|packs|packing)\s+(?:the\s+|a\s+|her\s+|his\s+|up\s+the\s+)?(?:\w+\s+)?(?:clothes|gifts)\b|\b(delivered|delivers|delivering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?groceries\b|\b(shook|shakes|shaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bags?|sacks?)\b|\b(hung|hangs|hanging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:garlands?|wreaths?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'lunch', subjects: ['lunch', 'lunches', 'lunchbox', 'lunchboxes', 'milk', 'bottle', 'bottles'], pattern: /\b(packed|packs|packing)\s+(?:the\s+|a\s+|her\s+|his\s+|up\s+the\s+)?(?:\w+\s+)?(?:lunch(?:es)?|lunchbox(?:es)?)\b|\b(delivered|delivers|delivering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?milk\b/i },
  { preset: 'pro-cardboard-hit', subject: 'box', subjects: ['box', 'boxes', 'toy', 'toys', 'cardboard'], pattern: /\b(packed|packs|packing)\s+(?:the\s+|a\s+|her\s+|his\s+|up\s+the\s+)?(?:\w+\s+)?(?:box(?:es)?|toys)\b(?!\s+of\s+(?:memories|memory|dreams|hopes|secrets|thoughts)\b)/i },
  { preset: 'pro-paper-shuffle', subject: 'packet', subjects: ['packet', 'packets', 'parcel', 'parcels', 'poster', 'posters', 'notice', 'notices', 'calendar', 'calendars', 'paper'], pattern: /\b(sealed|seals|sealing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:packets?|parcels?)\b(?!\s+of\s+(?:lies|memories|memory|dreams|hopes|secrets|thoughts)\b)|\b(hung|hangs|hanging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:posters?|notices?|calendars?)\b/i },
  { preset: 'pro-soft-slide', subject: 'parcel', subjects: ['parcel', 'parcels', 'poster', 'posters', 'packet', 'packets', 'envelope', 'envelopes', 'paper', 'card', 'cards', 'photo', 'photos', 'label', 'labels', 'tape', 'glue'], pattern: /\b(taped|tapes|taping)\s+(?:the\s+|a\s+|her\s+|his\s+|up\s+the\s+)?(?:\w+\s+)?(?:parcels?|posters?|packets?|envelopes?)\b(?![^.]*\bby\s+hand\b)|\b(glued|glues|gluing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:paper|envelopes?|cards?|photos?)\b|\b(pasted|pastes|pasting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?labels?\b/i },
  { preset: 'pro-steel-strike', subject: 'signboard', subjects: ['signboard', 'signboards', 'board', 'boards', 'nail', 'nails', 'hammer'], pattern: /\b(nailed|nails|nailing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?signboards?\b/i },
  { preset: 'pro-ceramic-clink', subject: 'lemonade', subjects: ['lemonade', 'milk', 'cocoa', 'bread', 'fish', 'sweets', 'sweet', 'chicken', 'cup', 'cups', 'spoon', 'plate', 'plates'], pattern: /\b(stirred|stirs|stirring)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:lemonade|milk|cocoa)\b|\b(served|serves|serving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bread|fish|sweets|chickens?)\b/i },
  { preset: 'pro-water-flow', subject: 'buttermilk', subjects: ['buttermilk', 'vinegar', 'bottle', 'bottles', 'jug', 'jugs'], pattern: /\b(poured|pours|pouring)\s+(?:the\s+|a\s+|her\s+|his\s+|out\s+the\s+)?(?:\w+\s+)?(?:buttermilk|vinegar)\b/i },
  { preset: 'pro-oil-sizzle', subject: 'mushrooms', subjects: ['mushroom', 'mushrooms', 'papaya', 'papayas', 'pan', 'pans', 'oil'], pattern: /\b(roasted|roasts|roasting|grilled|grills|grilling|fried|fries|frying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:mushrooms|papayas?)\b/i },
  { preset: 'pro-oven-tick', subject: 'pumpkin', subjects: ['pumpkin', 'pumpkins', 'oven', 'ovens', 'tray', 'trays'], pattern: /\b(baked|bakes|baking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?pumpkins?\b(?!\s+in\s+the\s+sun\b)/i },
  { preset: 'pro-water-boil', subject: 'peas', subjects: ['pea', 'peas', 'pot', 'pots', 'water'], pattern: /\b(boiled|boils|boiling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?peas\b/i },
  { preset: 'pro-wood-knock', subject: 'knife', subjects: ['knife', 'knives', 'papaya', 'papayas', 'mushroom', 'mushrooms', 'turmeric', 'mortar', 'board'], pattern: /\b(chopped|chops|chopping|sliced|slices|slicing|diced|dices|dicing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:papayas?|mushrooms)\b|\b(pounded|pounds|pounding|crushed|crushes|crushing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?turmeric\b/i },
  { preset: 'pro-water-flow', subject: 'uniform', subjects: ['uniform', 'uniforms', 'dress', 'dresses', 'frock', 'frocks', 'clothes', 'cloth', 'water', 'sink'], pattern: /\b(washed|washes|washing|rinsed|rinses|rinsing)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:uniforms?|dress(?:es)?|frocks?)\b/i },
  { preset: 'pro-soft-slide', subject: 'spectacles', subjects: ['spectacles', 'glasses', 'shoe', 'shoes', 'boot', 'boots', 'helmet', 'helmets', 'bucket', 'buckets', 'mug', 'mugs', 'wall', 'walls', 'cloth'], pattern: /\b(wiped|wipes|wiping|cleaned|cleans|cleaning|dusted|dusts|dusting)\s+(?:down\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:spectacles|glasses|shoes|boots|helmets?|buckets?|mugs?|walls)\b/i },
  { preset: 'pro-wood-creak', subject: 'sack', subjects: ['sack', 'sacks', 'rope', 'ropes'], pattern: /\b(untied|unties|untying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?sacks?\b/i },
  { preset: 'pro-water-flow', subject: 'teapot', subjects: ['teapot', 'teapots', 'drum', 'drums', 'canister', 'canisters', 'jar', 'jars', 'water', 'sink'], pattern: /\b(filled|fills|filling|refilled|refills|refilling|emptied|empties|emptying)\s+(?:out\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:teapots?|drums?|canisters?|jars?)\b(?!\s+with\s+(?:sand|soil|earth|stones?|gravel|rice|grain)\b)/i },
  { preset: 'pro-broom-sweep', subject: 'corridor', subjects: ['corridor', 'corridors', 'hallway', 'hallways', 'platform', 'platforms', 'pavement', 'pavements', 'footpath', 'footpaths', 'bridge', 'bridges', 'jetty', 'jetties', 'warehouse', 'warehouses', 'storeroom', 'storerooms', 'office', 'offices', 'temple', 'temples', 'dust', 'broom', 'brooms'], pattern: /\b(swept|sweeps|sweeping)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:corridors?|hallways?|platforms?|pavements?|footpaths?|bridges?|jetties|jetty|warehouses?|storerooms?|offices?|temples?)\b(?![^.]*\b(?:gaze|eyes|glance)\b)|\b(gathered|gathers|gathering)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?dust\b/i },
  { preset: 'pro-wood-creak', subject: 'chair', subjects: ['chair', 'chairs', 'stool', 'stools', 'bench', 'benches', 'desk', 'desks', 'cupboard', 'cupboards', 'fridge', 'fridges', 'lamp', 'lamps', 'plant', 'plants', 'pot', 'pots', 'shelf', 'shelves', 'roof', 'roofs', 'floor'], pattern: /\b(?:chairs?|stools?|bench(?:es)?|desks?|cupboards?)\s+(?:\w+ly\s+)?(squeaked|squeaks|squeaking)\b|\b(pushed|pushes|pushing|pulled|pulls|pulling|dragged|drags|dragging|shifted|shifts|shifting|moved|moves|moving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fridges?|refrigerators?|lamps?|plants?|pots?)\b|\b(arranged|arranges|arranging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?shelves\b|\b(climbed|climbs|climbing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?roofs?\b/i },
  { preset: 'pro-brake-squeal', subject: 'lorry', subjects: ['lorry', 'lorries', 'truck', 'trucks', 'brake', 'brakes'], pattern: /\b(braked|brakes|braking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?lorries\b|\b(braked|brakes|braking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?lorry\b/i },
  { preset: 'pro-motor-start', subject: 'lorry', subjects: ['lorry', 'lorries', 'truck', 'trucks', 'engine'], pattern: /\b(started|starts|starting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:lorry|lorries)\b(?!\s+(?:journey|trip|route|service)\b)/i },
  { preset: 'pro-water-flow', subject: 'canoe', subjects: ['canoe', 'canoes', 'boat', 'boats', 'oar', 'oars'], pattern: /\b(rowed|rows|rowing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?canoes?\b/i },
  { preset: 'pro-match-strike', subject: 'torch', subjects: ['torch', 'torches', 'diya', 'diyas', 'lamp', 'lamps', 'match', 'matches'], pattern: /\b(lit|lights|lighting|lighted)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+){0,2}?(?:torches|torch|diyas?)\b/i },
  { preset: 'pro-branch-snap', subject: 'tree', subjects: ['tree', 'trees', 'plant', 'plants', 'branch', 'branches'], pattern: /\b(pruned|prunes|pruning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:trees?|plants?)\b/i },
  { preset: 'pro-sand-drop', subject: 'horse', subjects: ['horse', 'horses', 'grain', 'hay', 'fodder'], pattern: /\b(fed|feeds|feeding)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?horses?\b/i },
  { preset: 'pro-leaf-rustle', subject: 'herbs', subjects: ['herb', 'herbs', 'chilli', 'chillies', 'tomato', 'tomatoes', 'leaf', 'leaves'], pattern: /\b(plucked|plucks|plucking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:herbs|chillies|tomatoes)\b/i },
  { preset: 'pro-soft-slide', subject: 'boat', subjects: ['boat', 'boats', 'room', 'rooms', 'house', 'houses', 'floor', 'floors', 'ceiling', 'ceilings', 'wall', 'walls', 'brush'], pattern: /\b(painted|paints|painting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:boats?|rooms?|houses?)\b|\b(whitewashed|whitewashes|whitewashing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?rooms?\b|\b(plastered|plasters|plastering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:floors?|ceilings?)\b/i },
  { preset: 'pro-alarm-ring', subject: 'buzzer', subjects: ['buzzer', 'buzzers', 'alarm', 'alarms'], pattern: /\bbuzzers?\s+(?:\w+ly\s+)?(sounded|sounds|sounding|buzzed|buzzes|buzzing|rang|rings|ringing)\b/i },
  { preset: 'pro-pump', subject: 'tyre', subjects: ['tyre', 'tyres', 'tire', 'tires', 'pump', 'pumps'], pattern: /\b(inflated|inflates|inflating)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:tyres?|tires?)\b/i },
  { preset: 'pro-footsteps', subject: 'field', subjects: ['field', 'fields', 'ground', 'yard'], pattern: /\b(ran|runs|running)\s+across\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?fields?\b/i },
  // Appliance switch-on tellings still silent (probe 2026-12-25,
  // ~170 switched/turned on/off lines): the geyser, cooler, air
  // and desert cooler, water pump, vacuum and vacuum cleaner,
  // drill and electric drill, freezer and deep freezer, toaster,
  // inverter, stabilizer, UPS, laptop, torch, lantern, speaker,
  // projector, camera, phone, mobile, cellphone, tablet, router,
  // modem, charger, bare saw, bare compressor, chimney, exhaust
  // and water purifier earned nothing when switched on, while
  // the near appliances (water heater, fan, pump, fridge,
  // circular saw, air compressor, computer, light) already
  // sounded; and the object-first telling ("switched the
  // washing machine / sewing machine / mixer grinder on") was
  // silent while "switched on the …" sounded. Each appliance
  // keeps its own existing preset where one honestly matches
  // (geyser is the water heater, cooler is its fan, freezer is
  // the fridge hum); the small electronics earn only the switch
  // click, never an invented running sound, and the toaster
  // earns the lever click, not the later pop. Established
  // silence stays exactly as judged: switching an appliance
  // OFF is silent (only toggle devices click), and the bare
  // heater, grinder, purifier, shaver, blanket, knife, maker
  // and cooker name no appliance sound on their own.
  { preset: 'pro-water-heater', subject: 'geyser', subjects: ['geyser', 'geysers', 'heater', 'heaters'], pattern: /\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+on\s+(?:the\s+|a\s+|her\s+|his\s+)(?:\w+\s+)?geysers?\b|\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:the\s+|a\s+|her\s+|his\s+)(?:\w+\s+)?geysers?\s+on\b/i },
  { preset: 'pro-fan', subject: 'cooler', subjects: ['cooler', 'coolers', 'fan', 'fans'], pattern: /\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+on\s+(?:the\s+|a\s+|her\s+|his\s+)(?:air\s+|desert\s+)?coolers?\b|\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:the\s+|a\s+|her\s+|his\s+)(?:air\s+|desert\s+)?coolers?\s+on\b/i },
  { preset: 'pro-pump', subject: 'pump', subjects: ['pump', 'pumps', 'water'], pattern: /\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+on\s+(?:the\s+|a\s+|her\s+|his\s+)water\s+pumps?\b|\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:the\s+|a\s+|her\s+|his\s+)water\s+pumps?\s+on\b/i },
  { preset: 'pro-vacuum', subject: 'vacuum', subjects: ['vacuum', 'vacuums', 'cleaner', 'cleaners'], pattern: /\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+on\s+(?:the\s+|a\s+|her\s+|his\s+)vacuums?(?:\s+cleaners?)?\b|\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:the\s+|a\s+|her\s+|his\s+)vacuums?(?:\s+cleaners?)?\s+on\b/i },
  { preset: 'pro-drill', subject: 'drill', subjects: ['drill', 'drills'], pattern: /\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+on\s+(?:the\s+|a\s+|her\s+|his\s+)(?:electric\s+)?drills?\b|\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:the\s+|a\s+|her\s+|his\s+)(?:electric\s+)?drills?\s+on\b/i },
  { preset: 'pro-fridge-hum', subject: 'freezer', subjects: ['freezer', 'freezers', 'fridge', 'fridges'], pattern: /\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+on\s+(?:the\s+|a\s+|her\s+|his\s+)(?:deep\s+)?freezers?\b|\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:the\s+|a\s+|her\s+|his\s+)(?:deep\s+)?freezers?\s+on\b/i },
  { preset: 'pro-washing-machine', subject: 'washing', subjects: ['washing', 'washer', 'washers', 'machine', 'machines'], pattern: /\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:the\s+|a\s+|her\s+|his\s+)washing\s+machines?\s+on\b/i },
  { preset: 'pro-sewing-machine', subject: 'sewing', subjects: ['sewing', 'machine', 'machines'], pattern: /\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:the\s+|a\s+|her\s+|his\s+)sewing\s+machines?\s+on\b/i },
  { preset: 'pro-stand-mixer', subject: 'mixer', subjects: ['mixer', 'mixers', 'grinder', 'grinders'], pattern: /\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:the\s+|a\s+|her\s+|his\s+)mixer\s+grinders?\s+on\b/i },
  { preset: 'pro-ui-toggle', subject: 'toaster', subjects: ['toaster', 'toasters', 'inverter', 'inverters', 'stabilizer', 'stabilizers', 'stabiliser', 'stabilisers', 'ups', 'laptop', 'laptops', 'torch', 'torches', 'lantern', 'lanterns', 'speaker', 'speakers', 'projector', 'projectors', 'camera', 'cameras', 'phone', 'phones', 'mobile', 'mobiles', 'cellphone', 'cellphones', 'tablet', 'tablets', 'router', 'routers', 'modem', 'modems', 'charger', 'chargers', 'saw', 'saws', 'compressor', 'compressors', 'chimney', 'chimneys', 'exhaust', 'purifier', 'purifiers', 'switch'], pattern: /\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+on\s+(?:the\s+|a\s+|her\s+|his\s+)(?:\w+\s+)?(?:toasters?|inverters?|stabilizers?|stabilisers?|ups|laptops?|torches|torch|lanterns?|speakers?|projectors?|cameras?|phones?|mobiles?(?:\s+phones?)?|cellphones?|tablets?|routers?|modems?|chargers?|saws?|compressors?|chimneys?|exhaust|water\s+purifiers?)\b|\b(switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\s+(?:the\s+|a\s+|her\s+|his\s+)(?:\w+\s+)?(?:toasters?|inverters?|stabilizers?|stabilisers?|ups|laptops?|torches|torch|lanterns?|speakers?|projectors?|cameras?|phones?|mobiles?(?:\s+phones?)?|cellphones?|tablets?|routers?|modems?|chargers?|saws?|compressors?|chimneys?|exhaust|water\s+purifiers?)\s+on\b/i },
  // Near-object tellings of established handling classes (probe
  // 2026-12-25: arranged cushions/documents/tools, sorted
  // fruits/seeds/coins/tools, collected tickets/money/
  // bottles, gathered stones/shells/flowers, folded tent/chair,
  // hung mirror, tied poles, sealed bag, painted table,
  // scrubbed shoes, dusted windowsill, polished furniture,
  // soaked towel/feet, pushed bicycle/motorcycle/car, pulled
  // chain/carrot/plug, dragged mattress/carpet/branch/boat,
  // moved television/washing machine/bookshelf, lifted ladder/
  // plank/toolbox/cylinder/drum/can/cover and carried firewood/
  // groceries/toolbox/ladder/mattress/television were silent
  // while their sibling objects already sounded). Each object
  // keeps the material sound its siblings earned. Established
  // silence stays exactly as judged: carried bag/box/lantern,
  // collected/gathered eggs, hung clothes/towel, tied parcel/rope, sorted laundry,
  // shoelaces/ribbon bare, opened/closed door/window/gate/shop/
  // fridge, washed hands, dried clothes/hair in the sun.
  { preset: 'pro-leaf-rustle', subject: 'cushions', subjects: ['cushion', 'cushions', 'fruit', 'fruits', 'seed', 'seeds', 'laundry', 'flower', 'flowers', 'tent', 'tents', 'bag', 'bags', 'groceries', 'grocery', 'carrot', 'carrots', 'branch', 'branches'], pattern: /\b(arranged|arranges|arranging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?cushions?\b|\b(sorted|sorts|sorting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:fruits|seeds)\b|\b(gathered|gathers|gathering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?flowers?\b|\b(folded|folds|folding)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?tents?\b|\b(sealed|seals|sealing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?bags?\b|\b(carried|carries|carrying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?groceries\b|\b(pulled|pulls|pulling)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?carrots?\b|\b(dragged|drags|dragging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?branch(?:es)?\b/i },
  { preset: 'pro-cardboard-hit', subject: 'toys', subjects: ['toy', 'toys', 'box', 'boxes'], pattern: /\b(arranged|arranges|arranging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?toys\b/i },
  { preset: 'pro-paper-shuffle', subject: 'documents', subjects: ['document', 'documents', 'ticket', 'tickets', 'paper', 'papers'], pattern: /\b(arranged|arranges|arranging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?documents?\b|\b(collected|collects|collecting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?tickets?\b/i },
  { preset: 'pro-coin-stack', subject: 'coins', subjects: ['coin', 'coins', 'money', 'rent'], pattern: /\b(sorted|sorts|sorting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?coins\b|\b(collected|collects|collecting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:money|rent)\b/i },
  { preset: 'pro-metal-clatter', subject: 'tools', subjects: ['tool', 'tools', 'chain', 'chains', 'cylinder', 'cylinders', 'drum', 'drums', 'can', 'cans', 'cover', 'covers', 'kettle', 'kettles', 'tray', 'trays'], pattern: /\b(arranged|arranges|arranging|sorted|sorts|sorting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?tools\b|\b(pulled|pulls|pulling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?chains?\b|\b(lifted|lifts|lifting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:gas\s+|water\s+|milk\s+|manhole\s+)?(?:cylinders?|drums?|cans?|covers?)\b|\b(carried|carries|carrying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:milk\s+)?(?:cans?|kettles?|trays?)\b/i },
  { preset: 'pro-ceramic-clink', subject: 'bottles', subjects: ['bottle', 'bottles', 'shell', 'shells', 'glass', 'glasses'], pattern: /\b(collected|collects|collecting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?bottles?\b|\b(gathered|gathers|gathering)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?shells?\b/i },
  { preset: 'pro-stone-hit', subject: 'stones', subjects: ['stone', 'stones', 'rock', 'rocks'], pattern: /\b(gathered|gathers|gathering|collected|collects|collecting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:stones?|rocks?)\b/i },
  { preset: 'pro-wood-creak', subject: 'chair', subjects: ['chair', 'chairs', 'parcel', 'parcels', 'pole', 'poles', 'bicycle', 'bicycles', 'motorcycle', 'motorcycles', 'car', 'cars', 'boat', 'boats', 'television', 'televisions', 'machine', 'machines', 'bookshelf', 'bookshelves', 'ladder', 'ladders', 'plank', 'planks', 'toolbox', 'toolboxes', 'computer', 'computers'], pattern: /\b(folded|folds|folding)\s+(?:up\s+)?(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?chairs?\b|\b(tied|ties|tying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?poles?\b|\b(pushed|pushes|pushing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bicycles?|motorcycles?|cars?)\b|\b(dragged|drags|dragging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?boats?\s+(?:onto|to|up)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:shore|beach|land|bank|sand)\b|\b(moved|moves|moving)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:televisions?|bookshelves|bookshelf)\b|\b(moved|moves|moving)\s+(?:the\s+|a\s+|her\s+|his\s+)?washing\s+machines?\b|\b(lifted|lifts|lifting|carried|carries|carrying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:ladders?|planks?|toolboxes|toolbox|televisions?)\b|\b(carried|carries|carrying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?computers?\b/i },
  { preset: 'pro-wood-knock', subject: 'mirror', subjects: ['mirror', 'mirrors', 'firewood', 'wood', 'wall', 'walls'], pattern: /\b(hung|hangs|hanging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?mirrors?\b|\b(carried|carries|carrying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?firewood\b/i },
  { preset: 'pro-soft-slide', subject: 'table', subjects: ['table', 'tables', 'shoe', 'shoes', 'windowsill', 'windowsills', 'furniture', 'mattress', 'mattresses', 'carpet', 'carpets', 'rug', 'rugs'], pattern: /\b(painted|paints|painting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?tables?\b|\b(scrubbed|scrubs|scrubbing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?shoes\b|\b(dusted|dusts|dusting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?windowsills?\b|\b(polished|polishes|polishing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?furniture\b|\b(dragged|drags|dragging|lifted|lifts|lifting|carried|carries|carrying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:mattresses|mattress|carpets?|rugs?)\b/i },
  { preset: 'pro-water-flow', subject: 'towel', subjects: ['towel', 'towels', 'feet', 'foot', 'water'], pattern: /\b(soaked|soaks|soaking)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:towels?|feet)\b/i },
  { preset: 'pro-water-splash', subject: 'boat', subjects: ['boat', 'boats', 'water', 'river', 'lake'], pattern: /\b(pushed|pushes|pushing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?boats?\s+into\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:water|river|lake|pond|sea)\b/i },
  { preset: 'pro-ui-toggle', subject: 'plug', subjects: ['plug', 'plugs', 'cord', 'cords', 'socket', 'sockets', 'switch'], pattern: /\b(pulled|pulls|pulling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:plugs?|cords?)\b(?!\s+on\b)/i },
  // A tumble/clothes dryer is a drum of laundry, not a hair
  // dryer (probe 2026-12-25: "switched on the tumble dryer"
  // and "the clothes dryer hummed" took the hair-dryer preset,
  // while "the dryer tumbled the towels", "ran the tumble
  // dryer" and "dried the clothes in the dryer" were silent).
  // The drum preset is its honest sound; a hair dryer still
  // roars, and a bare dryer humming stays the hair reading.
  { preset: 'pro-drum-dryer', subject: 'dryer', subjects: ['dryer', 'dryers', 'clothes', 'towels', 'laundry'], pattern: /\b(?:tumble|clothes)\s+dryers?\s+(?:\w+ly\s+)?(tumbled|tumbles|tumbling|hummed|hums|humming|whirred|whirs|rumbled|rumbles|ran|runs|started|starts)\b|\bdryers?\s+(?:\w+ly\s+)?(tumbled|tumbles|tumbling)\b|\b(ran|runs|running|started|starts|starting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:tumble|clothes)\s+dryers?\b|\b(switched|switches|switching|turned|turns|turning)\s+on\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:tumble|clothes)\s+dryers?\b|\b(switched|switches|switching|turned|turns|turning)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:tumble|clothes)\s+dryers?\s+on\b|\b(dried|dries|drying)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:clothes|towels|laundry)\b[^.]*\b(?:tumble\s+|clothes\s+)?dryers?\b/i },
  // A tractor ploughing or driving across a field is the same
  // chug as one rumbling; a fire engine racing past is a heavy
  // vehicle passing (no siren is asserted); snow crunching
  // under boots is the footstep the boots already earned.
  { preset: 'pro-tractor', subject: 'tractor', subjects: ['tractor', 'tractors', 'field', 'fields'], pattern: /\btractors?\s+(?:\w+ly\s+)?(ploughed|ploughs|ploughing|plowed|plows|plowing|drove|drives|driving|crossed|crosses)\b/i },
  { preset: 'pro-truck-pass', subject: 'truck', subjects: ['truck', 'trucks', 'engine', 'engines'], pattern: /\bfire\s+(?:engines?|trucks?)\s+(?:\w+ly\s+)?(raced|races|racing|passed|passes|passing|drove|drives|rumbled|rumbles|roared|roars)\b/i },
  { preset: 'pro-footsteps', subject: 'snow', subjects: ['snow', 'boot', 'boots'], pattern: /\bsnow\s+(?:\w+ly\s+)?(crunched|crunches|crunching|squeaked|squeaks)\b/i },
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
// Scoped figurative constructions, built once: this table used to be
// rebuilt inside figurativeSubject, i.e. once per rule per caption
// (~900x per line), which dominated SFX scanning cost on low-end
// machines. Behaviour is unchanged; only the allocation moved.
const SCOPED_FIGURATIVE: [string, RegExp][] = [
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
    // The book/drawer of a life or memories is a figure of
    // speech; a slammed book and a locked drawer still sound.
    ['book', /\bbooks? of (?:her|his|their|the) (?:life|memories|secrets|dreams)\b/i],
    ['drawer', /\bdrawers? of (?:memories|secrets|dreams)\b/i],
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
    // basement still thumps, and pumping up a ball/tyre is the
    // pump itself, so the ball object is exempt.
    ['pump', /\bpump(?:ed|s|ing)? (?:iron|up(?!\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:footballs?|basketballs?|volleyballs?|balls?|tyres?|tires?)\b))\b/i],
    // Rice spread on the ground to dry is not rice being ground,
    // and scales tipping in someone's favour is a verdict, not
    // a balance pan swinging. Ground spices and a grocer's
    // scales tipping under grain still sound.
    ['scales', /\b(?:scales?|balance)\s+(?:tipped|tips|tilted|tilts|swung|swings)\s+(?:in|against|towards?)\b/i],
    // A hail of bullets, a stream of visitors, the scales of
    // justice, a chain of events, casting a wide net, a camera
    // shutter and the loom of fate are figures of speech, not
    // weather, water, a grocer's balance, a bicycle chain, a
    // fishing net, a rolling shop shutter or weaving work.
    ['hail', /\bhail of (?:bullets|arrows|fire|debris|shrapnel|blows)\b/i],
    ['stream', /\bstreams? of (?:visitors|people|customers|traffic|words|complaints|data)\b/i],
    ['scales', /\bscales of justice\b/i],
    ['chain', /\bchain of (?:events|command|thought|evidence|custody)\b/i],
    ['net', /\bcast a (?:wide|wider) net\b/i],
    ['shutter', /\bcamera shutter\b/i],
    ['loom', /\bloom of (?:fate|destiny|life)\b/i],
    // Branches of government swaying, sweeping a room with a
    // gaze and steam rising from an argument are figures of
    // speech, not leaves, a broom or a pot. Real branches over
    // a roof, a swept veranda and steam from a pot still sound.
    ['branches', /\bbranches of (?:government|the bank|the company|the family|science|learning)\b/i],
    ['broom', /\bswept\b[^.]*\bwith (?:her|his|their) (?:gaze|eyes|glance)\b/i],
    ['steam', /\bsteam (?:rose|rises|hissed|hisses) from (?:the )?(?:argument|debate|anger|tension)\b/i],
    // Doors of opportunity, a panic button, a table of
    // contents, cabinet chairs, a book of life, a dosa stall
    // sizzling with gossip, the lid on corruption, plates
    // setting the scene, crumbs of comfort, waves of
    // applause, a boat rocked by scandal, fish pulled from a
    // menu and a cart of reform are figures of speech, not
    // doors, a lift button, a desk, classroom chairs, a
    // textbook, a tawa, a rice pot, dinner plates, swept
    // crumbs, water, a mooring, a net or a hand cart. The
    // real things still sound.
    ['doors', /\bdoors? of (?:opportunity|perception|fate)\b/i],
    ['button', /\bpanic button\b/i],
    ['table', /\btables? of contents\b/i],
    ['chairs', /\b(?:shuffled|shuffling) (?:the )?chairs? in the cabinet\b/i],
    ['book', /\bbooks? of (?:life|fate|destiny)\b/i],
    ['dosa', /\b(?:dosa|pancake) (?:stall|shop|stand|breakfast) (?:\w+ly )?sizzled with\b/i],
    ['lid', /\blids? on (?:corruption|secrecy|the scandal)\b/i],
    ['plates', /\bplates? set the scene\b/i],
    ['crumbs', /\bcrumbs? of (?:comfort|hope|information|evidence)\b/i],
    ['waves', /\bwaves? of (?:applause|relief|anger|panic|excitement)\b/i],
    ['boat', /\bboats? (?:was )?rocked by (?:the )?(?:scandal|news|crisis|revelation)\b/i],
    ['fish', /\bfish (?:was )?pulled from (?:the )?(?:menu|list)\b/i],
    ['cart', /\bcarts? of (?:reform|progress|history)\b/i],
    // Wood crackling with tension is a mood, not a hearth.
    ['wood', /\bwood (?:crackled|crackles|crackling) with (?:tension|energy|excitement|anticipation)\b/i],
];

let labelCacheText = '';
let labelCache: RegExp | null = null;
const abstractOfCache = new WeakMap<EventRule, RegExp>();
function figurativeSubject(rule: EventRule, text: string): boolean {
  // A determiner-led participle is a label, not the event:
  // "the served tea cooled", "the tied bundle rested", "the
  // delivered parcels waited" name a finished state, and the
  // transitive scan would otherwise claim the participle as
  // the verb. Only when that participle is this rule's own
  // verb and occurs once — a second, asserted use still fires.
  if (labelCacheText !== text) {
    labelCacheText = text;
    const label = text.match(/\b(?:the|a|an|this|that|these|those|her|his|their|my|your|our)\s+([a-z]+(?:ed|en)|wound|swept)\s+([a-z]+)\b/i);
    // Nouns ending in -en are not participles: "the children
    // clapped", "the women sang", "the garden gate" name people
    // and places, and the label guard silenced their real events.
    if (label && !['the','a','an','this','that','these','those'].includes(label[2].toLowerCase()) && !['children', 'women', 'men', 'garden', 'kitchen', 'chicken', 'oven', 'dozen', 'wooden', 'golden', 'woollen', 'woolen'].includes(label[1].toLowerCase())) {
      const participle = label[1].toLowerCase();
      labelCache = text.toLowerCase().split(participle).length - 1 === 1
        ? new RegExp(`\\b${participle}\\b`) : null;
    } else labelCache = null;
  }
  if (labelCache && labelCache.test(rule.pattern.source) && !(rule.preset==='pro-heated-blanket'&&/\bheated\s+blankets?\b/i.test(text))) return true;
  // A metaphorical internal alarm must not borrow a bicycle-bell
  // sound; physical bells on the wall still remain eligible.
  if(rule.subjects.includes('bell')&&/\balarm bells?\s+(?:\w+ly\s+)?(?:rang|ring|rings|ringing)\s+(?:in|inside)\s+(?:his|her|their|my|your|our|someone's)\s+(?:head|mind)\b/i.test(text))return true;
  // A named steam locomotive is not an iron. An explicit iron in
  // the same caption still gets its own asserted event.
  if(rule.preset==='pro-steam-iron'&&(/\bsteam\s+(?:engines?|locomotives?)\b/i.test(text)||/\bsteam\b[^.]*\b(?:pots?|kettles?|cookers?|pans?)\b/i.test(text))&&!/\birons?\b/i.test(text))return true;
  if(rule.preset==='pro-stand-mixer'&&/\b(?:grinders?|juicers?|blenders?)\b/i.test(text)&&!/\bmixers?\b/i.test(text))return true;
  if(rule.preset==='pro-shredder'&&/\bby hand\b/i.test(text)&&!/\bshredders?\b/i.test(text))return true;
  if(rule.preset==='pro-butter-churn'&&/\bby hand\b/i.test(text)&&!/\bbutter\s+churns?\b/i.test(text))return true;
  // Sweeping a room with her gaze is looking, not broom work:
  // the transitive scan (swept + room) would otherwise claim
  // it, as the veranda rule's gaze lookahead already judges.
  if (rule.preset === 'pro-broom-sweep' && /\b(?:swept|sweeps|sweeping)\b[^.]*\b(?:gaze|eyes|glance)\b/i.test(text)) return true;
  // "Photo frames" is a noun phrase, not framing a photo: the
  // stem scan would claim the noun as the verb after "photo".
  if (rule.subject === 'photo' && /\bphoto(?:graph)?s?\s+frames?\b/i.test(text) && !/\b(?:framed|framing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:photos?|photographs?|pictures?|portraits?)\b/i.test(text)) return true;
  // "Steamed the rice in the pot" is one steam event: the
  // locative noun "pot" must not be read as the potting verb
  // and add a sand drop on the same line. Scooping rice into
  // a pot and potting a seedling still sound.
  if (rule.preset === 'pro-sand-drop' && rule.pattern.source.includes('repotted') && /\b(?:in|into|on)\s+(?:the\s+|a\s+)?pots?\b/i.test(text) && !/\b(?:scooped|scoops|scooping|shovelled|shovels|shovelling|shoveled|shoveling|sifted|sifts|sifting|repotted|repots|repotting|potted|potting)\b/i.test(text)) return true;
  // "Wrung the towel dry" is one wringing event: the
  // resultative adjective "dry" must not be read as the
  // drying verb and add a soft slide. Drying/wiping plates
  // still sounds.
  if (rule.preset === 'pro-soft-slide' && rule.subject === 'plates' && /\bdry\b/i.test(text) && !/\b(?:dried|dries|drying|wiped|wipes|wiping)\b/i.test(text)) return true;
  // Growth/economy braking sharply is a slowdown figure, not
  // a driver on the pedal; a person braking hard still squeals.
  if (rule.preset === 'pro-brake-squeal' && rule.subject === 'brake' && /\b(?:growth|economy|inflation|prices|sales|momentum|progress|spending|demand)\s+(?:\w+ly\s+)?(?:braked|brakes|braking)\b/i.test(text)) return true;
  // "In the shop clicked the numbering machine": the shop is
  // setting, the machine clicked — the lock rule's shop host
  // must not steal a machine's click when no lock is named.
  if (rule.subject === 'lock' && /\b(?:clicked|clicks|snapped|snaps|clanked|clanks)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:machines?|stitchers?|binders?|press(?:es)?)\b/i.test(text) && !/\b(?:locks?|padlocks?|latch|bolt)\b/i.test(text)) return true;
  // Notes of a song are music, not banknotes being counted.
  if (rule.subject === 'notes' && /\bnotes? of (?:the |a )?(?:song|music|melody|tune|raga)\b/i.test(text)) return true;
  // Soup heated in a microwave is the appliance humming, not a
  // pot coming to the boil: the named microwave owns the heating.
  if (rule.subject === 'milk' && /\bmicrowaves?\b/i.test(text)) return true;
  // Coins poured into a bowl are a coin drop, not soup: the
  // container subject scan would otherwise claim the pour and
  // outrank the coins on the same verb.
  if (rule.subject === 'soup' && /\b(?:poured|pours|pouring)\b[^.]*\b(?:coins?|money|taka|rupees?)\b/i.test(text) && !/\b(?:soup|dal|juice|broth|batter|lemonade)\b/i.test(text)) return true;
  // Compound appliances sharing a head noun: a snow blower is
  // not a leaf blower, an ice maker is not a bread maker — the
  // modifier owns the sound, in the line and in pronoun context.
  // Rice spread on the ground to dry is not rice being ground:
  // the subject scan would claim the noun "ground" as the verb.
  if (rule.preset === 'pro-gristmill' && /\bon the ground\b/i.test(text) && !/\b(?:ground|grinds|grinding)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:spices?|turmeric|rice|grain|wheat|dal|lentils?|mustard|cumin|coriander|cardamom)\b/i.test(text)) return true;
  // A pump or generator of emotion/ideas is a metaphor even
  // when a rattling/rumbling verb follows it; the subject scan
  // would otherwise claim the machine noun across the phrase.
  if (rule.preset === 'pro-pump' && /\bpumps?\s+of\s+(?:emotion|ideas?|hope|fear|anger|joy|sorrow|memory|change|growth)\b/i.test(text) && !/\bwater\s+pumps?\s+(?:\w+ly\s+)?(?:rattled|rattles|clanked|clanks|knocked|knocks)\b/i.test(text)) return true;
  if (rule.preset === 'pro-generator' && /\bgenerators?\s+of\s+(?:emotion|ideas?|hope|fear|anger|joy|sorrow|memory|change|growth)\b/i.test(text) && !/\bgenerators?\s+(?:\w+ly\s+)?(?:rumbled|rumbles|rattled|rattles|thumped|thumps)\b/i.test(text)) return true;
  if (rule.preset === 'pro-leaf-blower' && /\bsnow\s+blowers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-snow-blower' && /\bleaf\s+blowers?\b/i.test(text)) return true;
  // A pressure washer is not a washing machine: the pressure
  // modifier owns the washer head noun exactly as snow/leaf
  // own the blower, unless a washing machine is also named.
  if (rule.preset === 'pro-washing-machine' && /\bpressure\s+washers?\b/i.test(text) && !/\bwashing\s+machines?\b/i.test(text)) return true;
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
  // Steaming rice is the steam hiss only when no appliance is
  // named: "steamed the rice in the rice cooker" is the cooker
  // working, not an iron, and both rules cue the same verb.
  if ((rule.preset === 'pro-steam-iron'||rule.preset === 'pro-cooking-steam') && /\b(?:steamed|steams|steaming)\b[^.]*\brice\s+cookers?\b/i.test(text) && !/\birons?\b/i.test(text)) return true;
  // The steam whistle belongs to kettle and pressure cooker:
  // a rice/slow cooker named as whistling earns none of it,
  // unless a kettle or pressure cooker is also named.
  if (rule.preset === 'pro-kettle-whistle' && /\b(?:rice|slow)\s+cookers?\s+(?:\w+ly\s+)?(?:whistled|whistles|whistling|hissed|hisses)\b/i.test(text) && !/\b(?:kettle|pressure\s+cookers?)\b/i.test(text)) return true;
  // A beeping signal is a pedestrian crossing only with its
  // modifier spoken; a phone signal beeping is not traffic.
  if (rule.preset === 'pro-traffic-signal' && !/\b(?:traffic|pedestrian|crossing)\s+signals?\b/i.test(text)) return true;
  // A light turning green is a signal changing, not a switch
  // clicking: the toggle needs its on/off construction spoken.
  if (rule.preset === 'pro-ui-toggle' && !/\b(?:switched|switches|switching|turned|turns|turning|flicked|flicks|flipped|flips)\b[^.]*\b(?:on|off)\b/i.test(text) && !/\blight\s+switch\s+(?:\w+ly\s+)?(?:clicked|clicks)\b/i.test(text) && !/\b(?:pressed|presses|pressing|pushed|pushes|pushing)\b[^.]*\bbutton\b/i.test(text) && !/\b(?:plugged|plugs|plugging)\b[^.]*\b(?:chargers?|phones?|laptops?|tablets?|computers?|printers?|televisions?|tv|radios?|fridges?|refrigerators?|kettles?|irons?|fans?)\b/i.test(text) && !/\b(?:changed|changes|changing|replaced|replaces|replacing)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:bulbs?|lamps?)\b/i.test(text) && !/\b(?:dialled|dialed|dials|dialing|dialling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:numbers?|phones?)\b/i.test(text) && !/\b(?:answered|answers|answering|picked up|picking up)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:phones?|telephones?|mobiles?|cellphones?|calls?)\b/i.test(text) && !/\b(?:changed|changes|changing|switched|switches|switching)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?channels?\b/i.test(text) && !/\b(?:unplugged|unplugs|unplugging)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:chargers?|phones?|laptops?|televisions?|tv|computers?|printers?|fridges?|refrigerators?|radios?|kettles?|irons?|fans?)\b/i.test(text) && !/\b(?:deleted|deletes|deleting)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:emails?|messages?|texts?)\b/i.test(text) && !/\b(?:pulled|pulls|pulling)\s+(?:the\s+|a\s+|her\s+|his\s+)?(?:\w+\s+)?(?:plugs?|cords?)\b(?!\s+on\b)/i.test(text)) return true;
  // A corporate umbrella dripping money is not rain water
  // dripping off a real umbrella by the door.
  if (rule.preset === 'pro-water-drop' && /\bumbrellas?\b[^.]*\b(?:dripped|drips|dripping)\s+(?:money|funds|profits?|cash)\b/i.test(text)) return true;
  // Clapping someone on the back is one hand, not a crowd
  // applauding; the subject scan would claim it anyway.
  if (rule.preset === 'pro-crowd-cheer' && /\bclapped\s+(?:her|him|them|me|us)\s+on\b/i.test(text) && !/\b(?:cheered|applauded)\b|\bclapped\s+(?:her\s+|his\s+|their\s+)?hands\b/i.test(text)) return true;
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
  // "She ground the coffee beans in the grinder" names the
  // coffee, not the compound: the beans own the plain grinder
  // (probe 2026-12-25). A spice grinder still earns none of it.
  if (rule.preset === 'pro-coffee-grinder' && /\bgrinders?\b/i.test(text) && !/\bcoffee\s+grinders?\b/i.test(text) && !/\bcoffee\b[^.]*\bgrinders?\b/i.test(text)) return true;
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
  if (rule.preset === 'pro-drum-dryer' && /\bdryers?\b/i.test(text) && !/\b(?:drum|tumble|clothes)\s+dryers?\b/i.test(text) && !/\bdryers?\s+(?:\w+ly\s+)?(?:tumbled|tumbles|tumbling)\b/i.test(text) && !/\b(?:dried|dries|drying)\b[^.]*\b(?:clothes|towels|laundry)\b[^.]*\bdryers?\b/i.test(text)) return true;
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
  if (rule.preset === 'pro-butter-churn' && /\bchurns?\b/i.test(text) && !/\bbutter\s+churns?\b/i.test(text) && !/\bchurn(?:ed|s|ing)?\b[^.]*\b(?:butter|cream|curd|yoghurt|yogurt)\b/i.test(text)) return true;
  if (rule.preset === 'pro-cream-separator' && /\bseparators?\b/i.test(text) && !/\bcream\s+separators?\b/i.test(text)) return true;
  if (rule.preset === 'pro-spray-chiller' && /\bchillers?\b/i.test(text) && !/\bspray\s+chillers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-fluid-bed-cooler' && /\bcoolers?\b/i.test(text) && !/\bfluid[\s-]bed\s+coolers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-vacuum-cooler' && /\bcoolers?\b/i.test(text) && !/\bvacuum\s+coolers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-vacuum' && /\bvacuum\s+coolers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-spiral-freezer' && /\bblast\s+freezers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-blast-chiller' && /\bspray\s+chillers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-hair-dryer' && /\b(?:freeze[\s-]|spray\s+|fluid[\s-]bed\s+|drum\s+|rotary\s+|belt\s+|tumble\s+|clothes\s+)dryers?\b/i.test(text) && !/\bhair\s+dryers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-conveyor' && /\broller\s+conveyors?\b/i.test(text)) return true;
  if (rule.preset === 'pro-screen-printer' && /\bprinters?\b/i.test(text) && !/\bscreen\s+printers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-pad-printer' && /\bprinters?\b/i.test(text) && !/\bpad\s+printers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-3d-printer' && /\bprinters?\b/i.test(text) && !/\b3d\s+printers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-printer' && /\b(?:screen|pad|3d)\s+printers?\b/i.test(text)) return true;
  if (rule.preset === 'pro-printer' && /\bprint(?:ed|s|ing)?\b[^.]*\bin\s+(?:her|his|their|the)\s+(?:memory|mind)\b/i.test(text)) return true;
  if (rule.preset === 'pro-offset-press' && /\bpress(?:es)?\b/i.test(text) && !/\boffset\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-fax-machine' && /\bmachines?\b/i.test(text) && !/\bfax\s+machines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-flexo-press' && /\bpress(?:es)?\b/i.test(text) && !/\bflexo(?:graphic)?\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-gravure-press' && /\bpress(?:es)?\b/i.test(text) && !/\bgravure\s+press(?:es)?\b/i.test(text)) return true;
  if (rule.preset === 'pro-document-scanner' && /\bscanners?\b/i.test(text) && !/\b(?:document|flatbed)\s+scanners?\b/i.test(text) && !/\bscan(?:ned|s|ning)?\b[^.]*\b(?:passports?|documents?|pages?|photos?|photographs?|receipts?|certificates?|forms?)\b/i.test(text)) return true;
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
  // Steam is a locomotive modifier here, not a cooking-vapor source.
  if (rule.preset === 'pro-cooking-steam' && /\bsteam\s+(?:engines?|locomotives?)\b/i.test(text) && !/\b(?:pots?|pans?|kettles?|cookers?|rice|vegetables?|dumplings?)\b/i.test(text)) return true;
  if (rule.preset === 'pro-steam-engine' && /\bengines?\b/i.test(text) && !/\bsteam\s+engines?\b/i.test(text)) return true;
  if (rule.preset === 'pro-motor-start' && /\bsteam\s+(?:engines?|locomotives?)\b/i.test(text)) return true;
  if (rule.preset === 'pro-foghorn' && /\bhorns?\b/i.test(text) && !/\bfog\s+horns?\b/i.test(text)) return true;
  if ((rule.preset === 'pro-ship-horn' || rule.preset === 'pro-car-horn') && /\b(?:foghorns?|fog\s+horns?)\b/i.test(text)) return true;
  if (rule.preset === 'pro-pipe-organ' && /\borgans?\b/i.test(text) && !/\b(?:pipe|church)\s+organs?\b/i.test(text)) return true;
  if (rule.preset === 'pro-spinning-wheel' && /\bwheels?\b/i.test(text) && !/\bspinning\s+wheels?\b/i.test(text) && !/\b(?:spun|spins|spinning)\s+(?:the\s+|a\s+)?(?:\w+\s+)?(?:thread|yarn|wool|cotton)\b/i.test(text)) return true;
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
  // subject of <abstract>: train of thought, wave of relief…
  let abstractOf = abstractOfCache.get(rule);
  if (!abstractOf) {
    abstractOf = new RegExp(`\\b(?:${rule.subjects.join('|')})\\s+of\\s+(?:the\\s+)?(?:${ABSTRACT_OF})\\b`, 'i');
    abstractOfCache.set(rule, abstractOf);
  }
  if (abstractOf.test(text)) return true;
  return SCOPED_FIGURATIVE.some(([subject, pattern]) => rule.subjects.includes(subject) && pattern.test(text));
}

const BLOCKED = /\b(?:no|not|never|without|might|could|perhaps|imagine|imagined|dream|dreams|dreamed|dreamt|daydreamed|pictured|hypothetical|if)\b/i;
// Idioms whose "no/not" does not negate the event: "not long before
// the bell rang", "no sooner had the rain started…".
const IDIOM = /\b(?:not long before|no sooner|not only)\b/gi;
const blockedIn = (clause: string) => BLOCKED.test(clause.replace(IDIOM, ' '));

/** Crude verb stem so rolling/rolls/rolled and ringing/rings meet. */
function stem(w: string): string {
  let s = '';
  for (const ch of w.toLowerCase()) if ((ch >= 'a' && ch <= 'z') || ch === "'") s += ch;
  if (s.endsWith('ing') && s.length > 5) s = s.slice(0, -3);
  else if (s.endsWith('ed') && s.length > 4) s = s.slice(0, -2);
  else if (s.endsWith('es') && s.length > 4) s = s.slice(0, -2);
  else if (s.endsWith('s') && s.length > 3) s = s.slice(0, -1);
  const last = s[s.length - 1];
  if (s.length > 1 && last === s[s.length - 2] && !'aeiou'.includes(last)) s = s.slice(0, -1);
  return s.endsWith('e') ? s.slice(0, -1) : s;
}

/** Verb phrases a rule listens for, read from its own pattern. */
const ruleVerbsCache = new WeakMap<EventRule, string[][]>();
function ruleVerbs(rule: EventRule): string[][] {
  // Parsed once per rule: invertedEvent asks every rule on every
  // caption, and re-parsing ~900 pattern sources per line was the
  // other half of the scanning cost. Same verbs, cached.
  let verbs = ruleVerbsCache.get(rule);
  if (!verbs) {
    const groups = [...rule.pattern.source.matchAll(/\((?!\?:)([^()]*)\)/g)];
    verbs = groups.flatMap(g => g[1].split('|').map(v => v.trim().split(/\s+/).map(stem)));
    ruleVerbsCache.set(rule, verbs);
  }
  return verbs;
}

const subjectFormsCache = new WeakMap<EventRule, Set<string>>();
function subjectForms(rule: EventRule): Set<string> {
  let forms = subjectFormsCache.get(rule);
  if (!forms) {
    forms = new Set(rule.subjects.flatMap(x => [x, x === 'glass' ? 'glasses' : `${x.replace(/s$/, '')}s`]));
    subjectFormsCache.set(rule, forms);
  }
  return forms;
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
function scanFrom(rule: EventRule, tokens: string[], i: number, stems: string[] = tokens.map(stem), verifiedPronounHead=false): number {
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
        if (j + 1 < tokens.length && verbs.some(v => v.length === 1 && v[0] === stems[j + 1])) return j + 1;
        break;
      }
      // "rain to fall tomorrow" is a forecast, not an event;
      // "rain began to fall" already started.
      if (tok === 'to' && !['began', 'started', 'continued'].includes(tokens[j - 1])) break;
      if (verbs.some(v => v.every((part, k) => (stems[j + k] ?? '') === part))) {
        // "the cup almost clinked": the event nearly happened,
        // which is to say it did not happen.
        if (['almost', 'nearly'].includes(tokens[j - 1] ?? '')) break;
        // "the motor turned off" is a stop, not a gear turning:
        // only the motor-stop rule may claim a turn/switch-off.
        if (rule.preset !== 'pro-motor-stop' && rule.preset !== 'pro-kettle-click' && rule.preset !== 'pro-rice-cooker' && rule.preset !== 'pro-ui-toggle' && (TURN_FORMS.has(tok) || SWITCH_FORMS.has(tok)) && tokens[j + 1] === 'off') continue;
        // A worked surface named earlier is not the machine
        // switched on later: "the fence waited. She switched
        // it on" must not claim the pressure washer through
        // its fence subject. Switch/turn scan claims need the
        // machine's own head noun as the subject token.
        if (!verifiedPronounHead && (TURN_FORMS.has(tok) || SWITCH_FORMS.has(tok)) && tokens[i] !== rule.subject && tokens[i] !== `${rule.subject.replace(/s$/, '')}s`) continue;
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

function scanEvent(rule: EventRule, tokens: string[], stems: string[]): number {
  for (let i = 0; i < tokens.length; i++) {
    if (!rule.subjects.includes(tokens[i])) continue;
    const at = scanFrom(rule, tokens, i, stems);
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
  'pro-paper-turn': { verbs: ['turn', 'turned', 'turns', 'turning', 'flip', 'flipped', 'flips', 'flipping'], objects: ['page', 'pages', 'book', 'books', 'textbook', 'textbooks', 'notebook', 'notebooks', 'register', 'registers', 'album', 'albums'] },
  'pro-stamp': { verbs: ['stamp', 'stamped', 'stamps', 'stamping'], objects: ['envelope', 'envelopes', 'paper', 'papers', 'document', 'documents', 'form', 'forms', 'letter', 'letters', 'passport', 'passports', 'parcel', 'parcels'] },
  'pro-pen-stroke': { verbs: ['write', 'wrote', 'writes', 'writing', 'draw', 'drew', 'draws', 'drawing', 'sign', 'signed', 'signs', 'signing', 'sketch', 'sketched', 'sketches', 'sketching', 'scribble', 'scribbled', 'scribbles', 'scribbling', 'underline', 'underlined', 'underlines', 'underlining'], objects: ['notebook', 'notebooks', 'paper', 'papers', 'letter', 'letters', 'diary', 'diaries', 'register', 'registers', 'form', 'forms', 'receipt', 'receipts', 'line', 'lines', 'name', 'names', 'signature', 'signatures', 'page', 'pages', 'answer', 'answers', 'word', 'words', 'date', 'dates', 'figure', 'figures'] },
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
  'pro-drum-beat': { verbs: ['beat', 'beats', 'beating', 'pound', 'pounded', 'pounds', 'pounding', 'thump', 'thumped', 'thumps', 'thumping', 'play', 'played', 'plays', 'playing'] },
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
  'pro-zipper': { verbs: ['zip', 'zipped', 'zips', 'zipping', 'unzip', 'unzipped', 'unzips', 'unzipping'], objects: ['zipper', 'zippers', 'bag', 'bags', 'jacket', 'jackets', 'coat', 'coats', 'dress', 'dresses', 'suitcase', 'suitcases', 'backpack', 'backpacks', 'tent', 'tents', 'purse', 'purses', 'wallet', 'wallets', 'handbag', 'handbags'] },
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
  'pro-fan': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['fan', 'fans'] },
  'pro-fridge-hum': { verbs: ['turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting'], objects: ['fridge', 'fridges', 'refrigerator', 'refrigerators'] },
  'pro-dishwasher': { verbs: ['run', 'ran', 'runs', 'running', 'start', 'started', 'starts', 'starting', 'switch', 'switched', 'switches', 'switching', 'turn', 'turned', 'turns', 'turning'], objects: ['dishwasher', 'dishwashers'] },
  // "She brewed the coffee", "she printed the letter", "she
  // blow-dried her hair": the worked thing is the object. Plain
  // "dried her hair" may be a towel, so only blow-drying (the
  // hyphen folds away in tokenising) earns the dryer; brewing
  // trouble and printing in memory name no coffee or page.
  'pro-toaster-pop': { verbs: ['pop', 'popped', 'pops', 'popping'], objects: ['toast', 'toaster', 'toasters'] },
  'pro-coffee-percolator': { verbs: ['brew', 'brewed', 'brews', 'brewing', 'percolate', 'percolated', 'percolates', 'percolating', 'turn', 'turned', 'turns', 'turning', 'switch', 'switched', 'switches', 'switching', 'start', 'started', 'starts', 'starting', 'run', 'ran', 'runs', 'running'], objects: ['coffee', 'percolator', 'percolators'] },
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
const COMPOUND_HEAD = new Set(['station', 'tower', 'room', 'house', 'shed', 'keeper', 'driver', 'operator', 'maker', 'shop', 'factory', 'purse', 'tour', 'museum', 'cooker', 'processor', 'journey', 'trip', 'route', 'service']);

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

const RUN_FORMS = new Set(['run', 'ran', 'runs', 'running']);
const START_FORMS = new Set(['start', 'started', 'starts', 'starting']);
const OPERATE_FORMS = new Set(['operate', 'operated', 'operates', 'operating']);
const USE_FORMS = new Set(['use', 'used', 'uses', 'using']);

/** Verb index of a transitive event for this rule, or -1. */
function transitiveEvent(rule: EventRule, tokens: string[]): number {
  const spec = TRANSITIVE[rule.preset];
  if (!spec) return -1;
  // Switched-on and ran tellings of a machine whose entry
  // already starts/runs/operates/uses it are the same event
  // (probe 2026-12-25: "switched on the lawn mower / chainsaw /
  // photocopier / shredder / drone / forklift / crane" and
  // "ran the treadmill / generator / air conditioner" were
  // silent while "started/operated/ran/hummed" sounded). The
  // alias verb only counts when the object is the machine's
  // own head noun, never its worked material ("switched on
  // the lawn/log/document/gate" stays silent), and particleOk
  // still demands "on", so appliance-off stays silent exactly
  // as judged. Entries with no machine verb (toaster pop,
  // printer, nail gun) keep their established reading.
  const specVerbs = new Set(spec.verbs);
  const machineVerb = [...START_FORMS, ...RUN_FORMS, ...OPERATE_FORMS, ...USE_FORMS].some(v => specVerbs.has(v));
  const startVerb = [...START_FORMS, ...OPERATE_FORMS, ...SWITCH_FORMS].some(v => specVerbs.has(v)) && rule.preset !== 'pro-thermostat';
  const aliasVerb = (tok: string) => !specVerbs.has(tok)
    && ((machineVerb && (SWITCH_FORMS.has(tok) || TURN_FORMS.has(tok)))
      || (startVerb && RUN_FORMS.has(tok) && rule.preset !== 'pro-kettle-click' && rule.preset !== 'pro-motor-stop'));
  const verbMatches = (tok: string) => specVerbs.has(tok) || aliasVerb(tok);
  if (!tokens.some(verbMatches)) return -1;
  const objects = spec.objects ? new Set(spec.objects) : subjectForms(rule);
  for (let v = 0; v < tokens.length; v++) {
    if (!verbMatches(tokens[v])) continue;
    // Participle adjective: "the shattered glass", "the dropped coins".
    if (v > 0 && DETERMINER.has(tokens[v - 1]) && /(?:ed|en)$/.test(tokens[v])) continue;
    // Infinitive intention, unless it already began: "to ring
    // tomorrow" is silent, "began to ring" has started.
    if (tokens[v - 1] === 'to' && !['began', 'started', 'continued'].includes(tokens[v - 2] ?? '')) continue;
    const before = tokens.slice(Math.max(0, v - 4), v);
    if (blockedIn(before.join(' ')) || before.some(t => UNREAL_BEFORE.has(t))) continue;
    // "she stopped ringing the bell": cessation, not a ringing.
    if (CESSATION.has(tokens[v - 1] ?? '') || (CESSATION.has(tokens[v - 2] ?? '') && (tokens[v - 1] ?? '').endsWith('ly'))) continue;
    // The phrasal particle spends one word of the object
    // window: "switched on the ice cream machine" puts the
    // head noun five words after the verb, one past the
    // plain window "started the ice cream machine" fits.
    const reach = (TURN_FORMS.has(tokens[v]) || SWITCH_FORMS.has(tokens[v])) && ['on', 'off'].includes(tokens[v + 1] ?? '') ? v + 7 : v + 5;
    for (let j = v + 1; j < Math.min(tokens.length, reach); j++) {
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
        // An alias verb (switched/turned on, ran) takes the
        // machine itself, named by its head noun: "switched on
        // the laminating machine" sounds, "switched on the
        // certificate" and "ran the page" do not. Keep scanning
        // past a modifier ("switched on the coffee percolator"
        // reaches the percolator).
        if (aliasVerb(tokens[v]) && tokens[j] !== rule.subject && tokens[j] !== `${rule.subject.replace(/s$/, '')}s`) continue;
        // Pour takes water, sail takes a vessel: "poured the ship"
        // and "sailed the water" are not events.
        if (rule.preset === 'pro-water-flow' && /^sail/.test(tokens[v]) !== ['ship', 'ferry', 'boat'].includes(tokens[j])) break;
        // Rev/start take the chainsaw itself, chainsawing takes
        // the timber: "started the log" is not a chainsaw event.
        if (rule.preset === 'pro-chainsaw' && /^(?:rev|start|switch|turn|run|ran)/.test(tokens[v]) !== ['chainsaw', 'chainsaws'].includes(tokens[j])) break;
        // Switch/turn/start take the appliance itself, the
        // worked-food verb takes the food: "started the
        // oranges" and "juiced the juicer" are not events, and
        // steaming takes milk while brewing takes espresso.
        if (rule.preset === 'pro-sewing-machine' && /^(?:turn|switch|start|run|ran)/.test(tokens[v]) !== (tokens[j] === 'sewing')) break;
        // Running takes the sandblaster itself, sandblasting
        // takes the surface: "ran the gate" and "sandblasted
        // the sandblaster" are not events.
        if (rule.preset === 'pro-sandblaster' && /^sandblast/.test(tokens[v]) === ['sandblaster', 'sandblasters', 'blaster', 'blasters'].includes(tokens[j])) break;
        if (rule.preset === 'pro-juicer' && /^(?:turn|switch|start|run|ran)/.test(tokens[v]) !== ['juicer', 'juicers'].includes(tokens[j])) break;
        if (rule.preset === 'pro-food-processor' && /^(?:turn|switch|start|run|ran)/.test(tokens[v]) !== ['processor', 'processors'].includes(tokens[j])) break;
        if (rule.preset === 'pro-stand-mixer' && /^(?:turn|switch|start|run|ran)/.test(tokens[v]) !== ['mixer', 'mixers'].includes(tokens[j])) break;
        if (rule.preset === 'pro-espresso-machine' && ((/^(?:turn|switch|start|run|ran|brew)/.test(tokens[v]) && tokens[j] !== 'espresso') || (/^steam/.test(tokens[v]) && tokens[j] !== 'milk'))) break;
        // Switch/turn/start/run take the percolator itself,
        // brewing takes the coffee: "switched on the coffee"
        // and "brewed the percolator" are not events. Keep
        // scanning past the coffee modifier.
        if (rule.preset === 'pro-coffee-percolator' && /^(?:turn|switch|start|run|ran)/.test(tokens[v]) !== ['percolator', 'percolators'].includes(tokens[j])) continue;
        // Switch/turn/start/prime take the pump itself, pumping
        // takes the water: "turned on the water heater" is the
        // heater's event, not a pump starting.
        if (rule.preset === 'pro-pump' && /^(?:turn|switch|start|run|ran|prime)/.test(tokens[v]) !== ['pump', 'pumps'].includes(tokens[j])) break;
        // Driving/starting takes the mower itself (a hay mower
        // included), mowing takes the ground: "drove the lawn"
        // and "mowed the mower" are not events.
        if (rule.preset === 'pro-lawn-mower' && /^(?:drive|drove|start|operate|switch|turn|run|ran)/.test(tokens[v]) !== ['mower', 'mowers'].includes(tokens[j])) continue; // modifier before the mower noun: keep scanning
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
        if (rule.preset === 'pro-coffee-grinder' && /^(?:turn|switch|start|run|ran)/.test(tokens[v]) !== ['grinder', 'grinders'].includes(tokens[j])) continue; // modifier before the appliance noun: keep scanning
        // Same binding for the older food-object appliances:
        // switching on takes the appliance itself, the worked
        // verb takes the food/cloth/hair — "turned on the coffee
        // grinder" is the grinder starting, not a microwave.
        if (rule.preset === 'pro-microwave' && /^(?:turn|switch|run|ran)/.test(tokens[v]) !== ['microwave', 'microwaves'].includes(tokens[j])) continue; // modifier before the appliance noun: keep scanning
        if (rule.preset === 'pro-blender' && /^(?:turn|switch|run|ran)/.test(tokens[v]) !== ['blender', 'blenders'].includes(tokens[j])) continue; // modifier before the appliance noun: keep scanning
        if (rule.preset === 'pro-steam-iron' && /^(?:turn|switch|run|ran)/.test(tokens[v]) !== ['iron', 'irons'].includes(tokens[j])) continue; // modifier before the appliance noun: keep scanning
        if (rule.preset === 'pro-hair-dryer' && /^(?:turn|switch|run|ran)/.test(tokens[v]) !== ['dryer', 'dryers'].includes(tokens[j])) continue; // modifier before the appliance noun: keep scanning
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
const invertedVerbsCache = new WeakMap<EventRule, { single: Set<string>; pairs: Map<string, Set<string>> }>();
function invertedEvent(rule: EventRule, tokens: string[], words: string[], stems: string[]): number {
  // Stem match, so "rolled" meets the rule's "rolls"; -ing forms
  // are excluded below (participle, not a finite inverted verb).
  if (!tokens.some(t => INVERSION_OPENER.has(t))) return -1;
  let verbLookup = invertedVerbsCache.get(rule);
  if (!verbLookup) {
    verbLookup = { single: new Set(), pairs: new Map() };
    for (const verb of ruleVerbs(rule)) {
      if (verb.length === 1) verbLookup.single.add(verb[0]);
      else if (verb.length === 2) {
        if (!verbLookup.pairs.has(verb[0])) verbLookup.pairs.set(verb[0], new Set());
        verbLookup.pairs.get(verb[0])!.add(verb[1]);
      }
    }
    invertedVerbsCache.set(rule, verbLookup);
  }
  const forms = subjectForms(rule);
  for (let v = 0; v < tokens.length; v++) {
    if (tokens[v].endsWith('ing')) continue;
    const verbLen = verbLookup.single.has(stems[v]) ? 1
      : verbLookup.pairs.get(stems[v])?.has(stems[v + 1] ?? '') ? 2 : 0;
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
      const compound=rule.preset.replace(/^pro-/,'').split('-');
      const literal=compound.length>1&&j+compound.length<=tokens.length&&compound.every((part,k)=>tokens[j+k]===part||k===compound.length-1&&tokens[j+k]===part+'s');
      if(literal)return v;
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
// Preserve the literal 3D printer modifier in both current and prior
// narration. Other digits keep the existing word-token behavior.
const soundToken=(w:string)=>/^3-?d[.,;!?]?$/i.test(w)?'3d':w.toLowerCase().replace(/[^a-z']/g,'');
const contextSegments = (context: string[]): ContextSegment[] =>
  context.map(c => ({ text: c, tokens: c.split(/\s+/).map(soundToken).filter(Boolean) }));

/** Recency score of a named mention of this rule's subject, or -1:
 *  same caption before the pronoun beats context, later context
 *  beats earlier, later in a caption beats earlier in it. Negated
 *  and figurative mentions do not count. */
const MENTION_IRREGULAR: Record<string, [string, string]> = { sheep: ['sheep', 'sheep'], deer: ['deer', 'deer'], wolf: ['wolf', 'wolves'], wolves: ['wolf', 'wolves'], goose: ['goose', 'geese'], mouse: ['mouse', 'mice'], crowd: ['crowd', 'crowd'], audience: ['audience', 'audience'], child: ['child', 'children'], children: ['child', 'children'], man: ['man', 'men'], men: ['man', 'men'], woman: ['woman', 'women'], women: ['woman', 'women'], bellows: ['bellows', 'bellows'] };
function mentionScore(rule: EventRule, plural: boolean, tokens: string[], before: number, segments: ContextSegment[]): number {
  // "glass" is singular despite its final s; its plural is glasses.
  // Sheep/deer keep one form for both numbers, wolf/goose/mouse
  // change inside the word — "Sheep filled the pen. They bleated"
  // must find its mention exactly as "frogs… they croaked" does.
  // A subject ending in -ss keeps it in the singular (press,
  // not pres; presses singularizes to press), as glass does.
  const forms = rule.subjects.map(s => MENTION_IRREGULAR[s] ? MENTION_IRREGULAR[s][plural ? 1 : 0] : s === 'glass' ? (plural ? 'glasses' : 'glass') : plural ? pluralOf(s) : s.endsWith('sses') ? s.slice(0, -2) : s.endsWith('ss') ? s : s.replace(/s$/, ''));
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
      // A bowl/cup/glass named as container is not the dish being
      // dropped: "coins lay in the bowl. She dropped it" is the
      // coins' number mismatch, not a ceramic clink.
      if (rule.preset === 'pro-ceramic-clink' && ['bowl', 'bowls'].includes(list[i])) continue;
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
      if (rule.preset === 'pro-stand-mixer' && !['mixer','mixers'].includes(list[i]) && !(['grinder','grinders'].includes(list[i])&&list[i-1]==='mixer')) continue;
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
      if (rule.preset === 'pro-hair-dryer' && ['freeze','spray','bed','drum','rotary','belt','tumble','clothes'].includes(list[i - 1] ?? '')) continue;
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
    const list=segments[seg].tokens,base=(seg+1)*1000;
    const at = search(list,list.length,base);
    if(at>=0){
      // An expressly named compound at the head of a simple preceding
      // sentence owns a following singular pronoun over the room,
      // window, counter or other incidental location. Keep the recency
      // of the caption itself, and never override an explicit newer
      // subject in the current caption.
      const compound=rule.preset.replace(/^pro-/,'').split('-');
      const head=DETERMINER.has(list[0])?1:0;
      if(!plural&&compound.length>=2&&compound.every((w,j)=>list[head+j]===w)&&
        ['stood','sat','waited','rested','lay','was','remained'].includes(list[head+compound.length])&&
        !list.slice(head+compound.length+1).some(t=>['and','then','but','while','whereas','because'].includes(t)))return base+900;
      return at;
    }
  }
  return -1;
}

function pronounEvents(text: string, tokens: string[], words: string[], context: string[], explicit: Set<string>, stems: string[]): SfxEvent[] {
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
      // Pronoun turn/switch may use the actual canonical named
      // machine in preceding context, not an incidental worked surface.
      const head=[rule.subject,pluralOf(rule.subject)];
      const explicitHead=tokens.slice(0,p).some(t=>head.includes(t))||segments.some(seg=>seg.tokens.some(t=>head.includes(t)));
      const at = scanFrom(rule, tokens, p, stems,explicitHead);
      if (at < 0) continue;
      // A bare grinder in preceding context is not a gristmill or a
      // named ingredient. The literal coffee/meat/bench grinder rules
      // retain their independent specific pronoun resolution.
      if(rule.preset==='pro-gristmill'&&segments.some(seg=>seg.tokens.some(t=>/^grinders?$/.test(t)))&&
        !segments.some(seg=>seg.tokens.some(t=>/^(?:gristmills?|millstones?|spices?|turmeric|pepper|rice|grain|wheat|masala|chillies|garlic|ginger|coconut|mortar|stone)$/.test(t))))continue;
      // Figurative guard only judges a rule that actually claimed
      // a verb; asking it of every rule on every caption was the
      // largest single scanning cost. Same suppression, later.
      if (figurativeSubject(rule, text)) continue;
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
      // Switched-on/ran pronoun tellings share the transitive
      // alias: a named machine switched on by pronoun is the
      // same starting event ("the lawn mower waited. She
      // switched it on"), with the same off silence.
      const spec = TRANSITIVE[rule.preset];
      if (!spec) continue;
      const specVerbs = new Set(spec.verbs);
      const alias = !specVerbs.has(tok)
        && (([...START_FORMS, ...RUN_FORMS, ...OPERATE_FORMS, ...USE_FORMS].some(x => specVerbs.has(x)) && (SWITCH_FORMS.has(tok) || TURN_FORMS.has(tok)))
          || ([...START_FORMS, ...OPERATE_FORMS, ...SWITCH_FORMS].some(x => specVerbs.has(x)) && rule.preset !== 'pro-thermostat' && RUN_FORMS.has(tok) && rule.preset !== 'pro-kettle-click' && rule.preset !== 'pro-motor-stop'));
      if (!specVerbs.has(tok) && !alias) continue;
      // "she turned it off" stops it; "turned it on" starts it;
      // bare "turned it" only rotates a gear/robot.
      if (!particleOk(rule.preset, tok, ['off', 'on', 'up', 'down'].includes(tokens[v + 2] ?? '') ? tokens[v + 2] : undefined)) continue;
      // A switch/turn/run pronoun claim needs the machine's
      // own head noun mentioned, not only its worked surface:
      // "the driveway waited. He turned it on" is not the leaf
      // blower, and "the kettle waited. She switched it on"
      // is the kettle, not the steam iron.
      if (SWITCH_FORMS.has(tok) || TURN_FORMS.has(tok) || RUN_FORMS.has(tok)) {
        const head = [rule.subject, `${rule.subject.replace(/s$/, '')}s`];
        const mentioned = tokens.slice(0, v).some(t => head.includes(t))
          || segments.some(seg => seg.tokens.some(t => head.includes(t)));
        if (!mentioned) continue;
      }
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


// Keyword prefilter: a rule can only claim a caption through its
// pattern literals, its named subjects/forms, or its transitive
// verbs/objects. If none of those words (or their stems) is spoken,
// the rule cannot fire, so its pattern and scans are skipped. This
// keeps ~900 rules from regex-testing every caption on a low-end
// machine; generic glue words are excluded or every rule would pass
// on "the". Extra literals only make the filter more permissive.
const KEYWORD_GLUE = new Set(['the', 'a', 'an', 'her', 'his', 'their', 'my', 'your', 'our', 'of', 'on', 'in', 'into', 'up', 'down', 'off', 'at', 'to', 'for', 'with', 'by', 'from', 'ly', 'ing', 'ed', 'es', 'was', 'were', 'are', 'is', 'be', 'been', 'and', 'or', 'not', 'no', 'near', 'over', 'under', 'against', 'through', 'across', 'before', 'after', 'while', 'when', 'than', 'then', 'but', 'if', 'as', 'it', 'its', 'this', 'that', 'these', 'those', 'them', 'him', 'us', 'me', 'we', 'you', 'he', 'she', 'they']);
const ruleKeywordsCache = new WeakMap<EventRule, Set<string>>();
function ruleKeywords(rule: EventRule): Set<string> {
  let keywords = ruleKeywordsCache.get(rule);
  if (!keywords) {
    keywords = new Set<string>();
    const add = (word: string) => { keywords!.add(word); keywords!.add(stem(word)); };
    add(rule.subject);
    for (const subject of rule.subjects) add(subject);
    for (const form of subjectForms(rule)) add(form);
    const spec = TRANSITIVE[rule.preset];
    if (spec) {
      for (const verb of spec.verbs) add(verb);
      for (const object of spec.objects ?? []) add(object);
    }
    for (const literal of rule.pattern.source.toLowerCase().match(/[a-z][a-z']*/g) ?? [])
      if (literal.length >= 3 && !KEYWORD_GLUE.has(literal)) add(literal);
    ruleKeywordsCache.set(rule, keywords);
  }
  return keywords;
}

/** Match only literal source identities, never an unspoken synonym from
 * the broad sound-recipe vocabulary. Multiword machine names remain whole. */
const sourceName=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
const sourceWords=(value:string)=>sourceName(value).split(/\s+/u).filter(Boolean);
const sameSourceWord=(a:string,b:string)=>a===b||a===b+'s'||b===a+'s'||a===b+'es'||b===a+'es'||
  [['leaf','leaves'],['wolf','wolves'],['child','children'],['man','men'],['woman','women'],['person','people']].some(([one,many])=>(a===one&&b===many)||(b===one&&a===many))||
  (/\p{Script=Bengali}/u.test(a)&&[b+'টি',b+'টা'].includes(a));
export function sourceFoleyMatches(value:string,owner:string):boolean{
 const words=sourceWords(value),wanted=sourceWords(owner);
 return !!wanted.length&&words.some((_,i)=>wanted.every((part,j)=>sameSourceWord(words[i+j]??'',part)));
}
/** A physical sound recipe may list many aliases, but only the actually
 * asserted participant may own it. Prefer a named compound over its bare
 * head; otherwise prefer the grammatical subject before the verb, or the
 * transitive/inverted object after it. Pronouns can recover a recent named
 * source, never an incidental late place reference. Empty means unknown. */
export function narratedFoleySourceOwners(caption:string,event:SfxEvent,previousCaption:string|string[]=''):string[]{
 const aliases=[...new Set([event.subject,...(event.subjects??[])].map(sourceName).filter(Boolean))];
 const compound=sourceName(event.preset.replace(/^pro-/,''));
 if(compound.includes(' '))aliases.push(compound);
 type Hit={name:string;start:number;end:number;size:number};
 const hits=(raw:string[],lo:number,hi:number):Hit[]=>{
  const words=raw.map(sourceName),result:Hit[]=[];
  for(let i=lo;i<hi;i++)for(const alias of aliases){
   const parts=sourceWords(alias);if(!parts.length||i+parts.length>hi)continue;
   if(parts.every((part,j)=>sameSourceWord(words[i+j]??'',part)))result.push({name:words.slice(i,i+parts.length).join(' '),start:i,end:i+parts.length,size:parts.length});
  }
  // Remove names that are only the interior of a more precise compound.
  return result.filter(h=>!result.some(m=>m.size>h.size&&m.start<=h.start&&m.end>=h.end));
 };
 const rankBefore=(a:Hit,b:Hit)=>b.end-a.end||b.size-a.size;
 const rankAfter=(a:Hit,b:Hit)=>a.start-b.start||b.size-a.size;
 const contextual=()=>{
  const prior=(Array.isArray(previousCaption)?previousCaption:[previousCaption]).filter(Boolean).slice(-2);
  for(const line of [...prior].reverse()){
   const raw=line.trim().split(/\s+/u),c=hits(raw,0,raw.length).sort(rankBefore);
   if(c.length){
    // Pronoun ownership is ambiguous when two differently named
    // interchangeable participants were coordinated in one source clause.
    if(c.some(h=>h.name!==c[0].name&&raw.slice(Math.min(h.end,c[0].end),Math.max(h.start,c[0].start)).some(w=>/^(?:and|or)$/i.test(sourceName(w)))))return [];
    return [c[0].name];
   }
  }
  return [];
 };
 const raw=caption.trim().split(/\s+/u),v=event.wordIndex;
 if(v<0||v>=raw.length)return [];
 let lo=Math.max(0,v-8),hi=Math.min(raw.length,v+9);
 for(let j=v-1;j>=lo;j--)if(/[;.!?—]$/.test(raw[j])||
   (/^(?:while|then|but|because|when|as|and)$/i.test(sourceName(raw[j]))&&
    /^(?:the|a|an|she|he|they|it|we|i|you|her|his|their)$/i.test(sourceName(raw[j+1]??'')))){lo=j+1;break;}
 for(let j=v;j<hi-1;j++)if(/[;.!?—]$/.test(raw[j])){hi=j+1;break;}
 const before=hits(raw,lo,v).sort(rankBefore),after=hits(raw,v+1,hi).sort(rankAfter);
 const priorWords=raw.slice(lo,v).map(sourceName),nextWords=raw.slice(v+1,hi).map(sourceName);
 const isPronoun=priorWords.some(w=>/^(?:it|its|they|their|them)$/i.test(w));
 const atPronoun=nextWords[0]&&/^(?:it|them|this|that|these|those)$/i.test(nextWords[0]);
 // Vessel/vehicle horn belongs to its explicitly named vehicle, or
 // the recent possessive source. A horn subcomponent may also carry it.
 if(event.preset==='pro-ship-horn'||event.preset==='pro-car-horn'){
  const vehicle=(h:Hit)=>!/^horns?$/.test(h.name);
  const candidates=[...before.filter(vehicle),...after.filter(vehicle).filter(h=>!raw.slice(v+1,h.start).some(w=>/^(?:near|beside|behind|inside|at|by|along|toward|towards)$/i.test(sourceName(w))))];
  if(isPronoun&&!before.some(vehicle)){const c=contextual();return c.length?[...c,'horn']:[];}
  if(candidates.length){const h=candidates[0];return [h.name,...(sourceFoleyMatches(h.name,'horn')?[]:['horn'])];}
 }
 if(isPronoun&&!before.length){const c=contextual();if(c.length||after.some(h=>raw.slice(v+1,h.start).some(w=>/^(?:near|beside|behind|inside|at|by|along|toward|towards)$/i.test(sourceName(w)))))return c;}
 if(atPronoun&&!before.length)return contextual();
 if(before.length){
  // “Engine of the train” keeps the head, not its modifier.
  const head=before.find(h=>h!==before[0]&&raw.slice(h.end,before[0].start).some(w=>sourceName(w)==='of'));
  return [head?.name??before[0].name];
 }
 if(after.length)return [after[0].name];
 return contextual();
}

/** Real narrated events in a caption, in spoken order, max 2. */
export function detectSfxEvents(caption: string, previousCaption: string | string[] = ''): SfxEvent[] {
  const context = (Array.isArray(previousCaption) ? previousCaption : [previousCaption]).filter(Boolean).slice(-2);
  const text = caption.trim();
  if (!text || text.endsWith('?')) return [];
  const words = text.split(/\s+/);
  const tokens = words.map(soundToken);
  const stems = tokens.map(stem);
  const spoken = new Set([...tokens, ...stems]);
  const events: SfxEvent[] = [];
  const invertedClaims=new Set<SfxEvent>();
  for (const rule of RULES) {
    let candidate = false;
    for (const keyword of ruleKeywords(rule)) if (spoken.has(keyword)) { candidate = true; break; }
    if (!candidate) continue;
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
    // Cessation gerund claimed by adjacency ("she stopped ringing
    // the bell" via the stop-bell pattern): the ending sound does
    // not fire, exactly as scan/transitive already judge. A later
    // asserted event in the same line can still claim below.
    if (at >= 0 && tokens[at]?.endsWith('ing')
      && (CESSATION.has(tokens[at - 1] ?? '')
        || (CESSATION.has(tokens[at - 2] ?? '') && (tokens[at - 1] ?? '').endsWith('ly')))) at = -1;
    // Nearly happening is not happening, pattern path included
    // ("she almost rang the bell" via the stop-bell pattern).
    if (at >= 0 && ['almost', 'nearly'].includes(tokens[at - 1] ?? '')) at = -1;
    if (at < 0) at = scanEvent(rule, tokens, stems);
    // Transitive telling ("she rang the bell") may be the same
    // event earlier in the line; the cue belongs on the first
    // spoken telling, whichever construction carries it.
    const transitiveAt = transitiveEvent(rule, tokens);
    if (transitiveAt >= 0 && (at < 0 || transitiveAt < at)) at = transitiveAt;
    const invertedAt = invertedEvent(rule, tokens, words, stems);
    if (invertedAt >= 0 && (at < 0 || invertedAt < at)) at = invertedAt;
    // Adjacency pattern claiming "turbine turned" in "the turbine
    // turned off": that is the motor-stop rule's event, not this one.
    // The switch click itself is exempt: "switched off the light"
    // is the ui-toggle's own event, exactly as "turned the light
    // off" already sounded (probe 2026-12-25).
    if (at >= 0 && rule.preset !== 'pro-motor-stop' && rule.preset !== 'pro-kettle-click' && rule.preset !== 'pro-rice-cooker' && rule.preset !== 'pro-ui-toggle' && (TURN_FORMS.has(tokens[at]) || SWITCH_FORMS.has(tokens[at])) && (tokens[at + 1] === 'off' || (OBJECT_PRONOUN.has(tokens[at + 1] ?? '') && tokens[at + 2] === 'off'))) at = -1;
    // Figurative guard only judges a candidate event (see
    // pronounEvents): a rule that claimed nothing needs no guard.
    // Bare 'dock' after a locative determiner is a noun, not
    // the finite event in 'the boat waited by the dock'.
    if(at>=0&&rule.preset==='pro-water-flow'&&tokens[at]==='dock'&&
      DETERMINER.has(tokens[at-1]??'')&&['by','near','at','beside','on','in','toward','towards'].includes(tokens[at-2]??''))at=-1;
    // In named compounds, the head noun ('butter churn',
    // 'hydraulic press') is not a second spoken action.
    if(at>=0&&rule.preset==='pro-butter-churn'&&tokens[at]==='churn'&&tokens[at-1]==='butter')at=-1;
    if(at>=0&&rule.preset==='pro-hydraulic'&&tokens[at]==='press'&&tokens[at-1]==='hydraulic')at=-1;
    if(at>=0&&rule.preset==='pro-paper-shuffle'&&tokens[at]==='hand'&&tokens[at-1]==='by')at=-1;
    if (at >= 0 && figurativeSubject(rule, text)) at = -1;
    // Old industrial-family rules intentionally required their distinctive
    // head. Later generic run aliases must not turn an unspecified mixer,
    // dryer or oven into an invented stand mixer, hair dryer or oven tick.
    // Keep the named appliance and explicit sounded/started verb controls.
    if(at>=0&&RUN_FORMS.has(tokens[at])){
      const following=tokens.slice(at+1,Math.min(tokens.length,at+7));
      if(rule.preset==='pro-stand-mixer'&&following.some(t=>/^mixers?$/.test(t))&&!following.some((t,i)=>/^mixers?$/.test(t)&&(following[i-1]==='stand'||following[i+1]==='grinder')))at=-1;
      if(rule.preset==='pro-hair-dryer'&&following.some(t=>/^dryers?$/.test(t))&&!following.some((t,i)=>/^dryers?$/.test(t)&&following[i-1]==='hair'))at=-1;
      if(rule.preset==='pro-oven-tick'&&following.some(t=>/^ovens?$/.test(t))&&!following.some((t,i)=>/^ovens?$/.test(t)&&['kitchen','household'].includes(following[i-1])))at=-1;
    }
    if(at>=0&&rule.preset==='pro-motor-stop'&&(TURN_FORMS.has(tokens[at])||SWITCH_FORMS.has(tokens[at]))){
      const following=tokens.slice(at+1,Math.min(tokens.length,at+7));
      // Switching an unnamed machine off does not specify a motor or a
      // particular audible stopping mechanism. Explicit engines/motors
      // and actual stopped/shut-down machine verbs keep their own cues.
      if(following.some(t=>/^machines?$/.test(t))&&!following.some(t=>/^(?:engines?|motors?|turbines?|conveyors?)$/.test(t)))at=-1;
    }
    if(at>=0&&rule.preset==='pro-spinning-wheel'&&/^(?:spun|spins?|spinning)$/.test(tokens[at])&&tokens[at+1]==='a'&&tokens[at+2]==='yarn'){
      let end=at+3;while(end<tokens.length&&!/[,;.!?—]$/.test(words[end-1])&&tokens[end]!=='and'&&tokens[end]!=='but')end++;
      if(!tokens.slice(at+3,end).some(t=>/^(?:wheels?|wool|cotton|threads?|spindles?|fibres?|fibers?|looms?)$/.test(t)))at=-1;
    }
    if(at>=0&&rule.preset==='pro-wood-creak'&&rule.subject==='ladder'&&/^(?:climbed|climbs?|climbing)$/.test(tokens[at])){
      const following=tokens.slice(at+1,Math.min(tokens.length,at+6));
      if(following.some(t=>/^(?:stairs|staircase|steps)$/.test(t))&&!following.some(t=>/^(?:wooden|wood|timber)$/.test(t)))at=-1;
    }
    if (at >= 0) {
      const subjects = rule.preset === 'pro-ship-horn' ? [...rule.subjects, 'horn'] : rule.subjects;
      const event={ preset: rule.preset, subject: rule.subject, subjects, wordIndex: at, cueWord: words[at] };
      events.push(event);
      if(invertedAt===at)invertedClaims.add(event);
    }
  }
  // A context-named subject owns its pronoun verb over a generic
  // pronoun pattern: "The children filled the yard. They laughed"
  // is the children's giggle, not an adult laugh, even though
  // "they laughed" alone matches the adult rule.
  const contextual = [
    ...pronounEvents(text, tokens, words, context, new Set(events.map(e => e.preset)), stems),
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
  // A specific named compound beats a generic alias of the SAME
  // subject, never the earlier head of a different subject. For example
  // pressure washer, ice maker, and coffee grinder are not a cooker,
  // clinking ice, or a general mixer. Derive the compound from the
  // existing preset/subject vocabulary rather than adding sound guesses.
  const claims = new Map<SfxEvent,{at:number,specificity:number,locatedHead:boolean}>();
  const sameWord=(a:string,b:string)=>a===b||a===b+'s'||b===a+'s';
  for(const event of events){
    const fallback=subjectAt(event);
    let best={at:fallback,specificity:0,locatedHead:false};
    const lo=Math.max(0,event.wordIndex-8),hi=Math.min(tokens.length,event.wordIndex+9);
    const span=(at:number,end:number)=>!words.slice(Math.min(at,event.wordIndex),Math.max(end-1,event.wordIndex)).some(w=>/[,;.!?—]$/.test(w));
    const preset=event.preset.replace(/^pro-/,'').split('-');
    const joined=[] as string[][];
    if(preset.length===1){for(let i=lo;i+1<hi;i++){if(sameWord(tokens[i]+tokens[i+1],preset[0]))joined.push([tokens[i],tokens[i+1]]);}}
    // Rank a literal preset name only at the
    // same earliest alias position, or when it contains that position.
    // This keeps "engine of the train" owned by the head engine.
    for(const phrase of [preset,...joined]){
      for(let i=lo;i+phrase.length<=hi;i++){
        if(i<=event.wordIndex&&event.wordIndex<i+phrase.length)continue;
        if(!span(i,i+phrase.length)||!phrase.every((part,j)=>sameWord(tokens[i+j],part)))continue;
        // A leading location can contain a misleading alias (laundry
        // room -> dryer). Only prefer the actual named grammatical head
        // when the locative phrase is explicitly closed by a determiner
        // and the exact compound immediately precedes the event verb.
        // Never reinterpret a real earlier head such as engine of a train.
        const locatedHead=phrase.length>=2&&i>=3&&
          ['in','inside','at','near','beside','within','outside','behind','under','on'].includes(tokens[0])&&
          ['the','a','an','this','that'].includes(tokens[i-1])&&
          i+phrase.length===event.wordIndex&&
          !tokens.slice(1,i-1).some(t=>['and','or','but','of','while','then','because','when','if'].includes(t));
        if(!locatedHead&&(i>fallback||fallback>=i+phrase.length))continue;
        const specificity=3+phrase.length*2;
        if(locatedHead&&!best.locatedHead||locatedHead===best.locatedHead&&(i<best.at||i===best.at&&specificity>best.specificity))best={at:i,specificity,locatedHead};
      }
    }
    claims.set(event,best);
  }
  return events
    .sort((a, b) => a.wordIndex - b.wordIndex || Number(contextualSet.has(b)) - Number(contextualSet.has(a)) || Number(invertedClaims.has(b))-Number(invertedClaims.has(a)) || Number(claims.get(b)!.locatedHead)-Number(claims.get(a)!.locatedHead) || claims.get(a)!.at-claims.get(b)!.at || claims.get(b)!.specificity-claims.get(a)!.specificity)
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
