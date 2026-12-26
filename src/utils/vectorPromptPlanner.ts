import {MAX_VECTOR_PATHS} from './vectorLimits';
import {compileVectorForgeDirection,type VectorDrawingDirection,type VectorDrawingInstruction} from './vectorDirectedDrawing';
import type {VectorPath,VectorNode} from './vectorForge';
import {generatedArtworkFootprint} from './vectorComposition';
import type {VectorGenerationContract} from './vectorGenerationContract';
import {animalBuilders} from './vectorAnimals';
import {peopleBuilders} from './vectorPeople';
import {buildHumanPose,type HumanPose} from './vectorHumanPose';
import {worldBuilders} from './vectorUncommonWorld';
import {designedCloudNodes,horizonNodes,scenePalettes} from './vectorShapeLanguage';
import {sceneDepthPaths} from './vectorSceneDepth';
import {groundDetail,groundDetailPalette} from './vectorGroundDetail';
import {gradedPalette,toScenePalette} from './vectorPaletteGrade';
import {buildAnimalFamily,type AnimalFamilyKind} from './vectorAnimalFamilies';
import {defaultNaturePalettes,designedHouse,designedMountain,designedRiver,designedSun,designedTree} from './vectorNatureFamilies';
import {D} from './sentenceDraw';
import {blendPaths,liveCorners,scatterBrush} from './vectorIllustratorTools';
import {flattenNodes} from './vectorIllustratorControls';
import {planVectorForgeBrainPrompt,vectorForgeBrainKnows,vectorForgeBrainSubjectMatches,VECTOR_FORGE_BRAIN_SUBJECTS} from './vectorForgeBrain';
import {planNaturalLandscape} from './vectorNaturalLandscape';
import {planOpenVectorComposition,requestsOpenVectorComposition} from './vectorOpenComposition';

// Offline semantic planner. Its procedural component vocabulary is deliberately bounded;
// unrecognized concepts must fail rather than substitute an unrelated stock illustration.
type Subject='camera'|'rocket'|'plant'|'clock'|'bulb'|'satellite'|'person'|'tree'|'mountain'|'wave'|'sun'|'cloud'|'city'|'house'|'bridge'|'factory'|'car'|'train'|'boat'|'airplane'|'book'|'smartphone'|'laptop'|'coin'|'chart'|'heart'|'globe'|'gear'|'farm'|'brain'|'shield'|'speech'|'pin'|'magnifier'|'key'|'trophy'|'river'|'elephant'|'bird'|'deer'|'butterfly'|'giraffe'|'tiger'|'whale'|'eagle'|'fish'|'bee'|'snake'|'cow'|'goat'|'horse'|'monkey'|'camel'|'woman'|'child'|'elderly'|'farmer'|'doctor'|'teacher'|'fisherman'|'worker'|'scientist'|'volcano'|'glacier'|'waterfall'|'desert'|'coral'|'dna'|'atom'|'virus'|'telescope'|'microscope'|'dam'|'windturbine'|'solarpanel'|'oilrig'|'submarine'|'lighthouse'|'balloon'|'drone'|'robot'|'temple'|'pyramid'|'hut'|'rickshaw'|'bullockcart'|'fishingboat'|'teagarden'|'ricepaddy'|'flood'|'drought'|'wildfire'|'earthquake'|'crowd'|'parliament'|'court'|'hospital'|'bazaar'|'vault'|'crash'|'hourglass'|'domino'|'puzzle'|'magnet'|'anchor'|'crown'|'mask'|'scales';
type Paint=Omit<VectorPath,'name'|'nodes'|'closed'|'contours'|'pathId'|'hidden'|'locked'>;
type Accent={base:string;light:string;dark:string};
const colors:Record<string,string>={teal:'#398f91',blue:'#4379c8',red:'#c84b54',green:'#4d9161',purple:'#8c61b7',orange:'#da8946',yellow:'#d3a83c',pink:'#cf7299',black:'#353d4d',white:'#e7e9e6',silver:'#a4b5bd',gold:'#c7a05b',turquoise:'#3aa6a0',peach:'#f2a56b',cream:'#f6e7c8',navy:'#22344d',slate:'#4a5d73',crimson:'#b03040',coral:'#e86a5a',amber:'#e8a33d',ivory:'#f7f0dc',indigo:'#33406e'};
const mix=(a:string,b:string,n:number)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-n)+parseInt(b.slice(i,i+2),16)*n).toString(16).padStart(2,'0')).join('');
const palette=(base:string):Accent=>({base,light:mix(base,'#f2ead8',.3),dark:mix(base,'#1c2a30',.42)});
const grad=(from:string,to:string,angle=90)=>({from,to,angle});
const baseStyle=(fill:string,extra:Partial<Paint>={}):Paint=>({fill,stroke:'none',width:0,...extra});
type PartColorRule={aliases:readonly string[];requirement:string;targets:RegExp};
// Planner union: main's named-part colors for the original six subjects,
// alongside the feature branch's 105 families (which keep their own palettes).
const partColorRules:Partial<Record<Subject,readonly PartColorRule[]>>={
 camera:[{aliases:['optical lens','lens'],requirement:'Optical lens',targets:/^lens-(glass|ring|ridge|inner)$/},{aliases:['shutter release','shutter'],requirement:'Shutter release',targets:/^shutter$/}],
 rocket:[{aliases:['exhaust flames','exhaust flame','flames','flame'],requirement:'Exhaust flame',targets:/^flame-(outer|inner)$/},{aliases:['porthole','window'],requirement:'Porthole',targets:/^porthole-glass$/},{aliases:['nose cone'],requirement:'Nose cone',targets:/^nose$/}],
 plant:[{aliases:['ceramic pot','pot'],requirement:'Ceramic pot',targets:/^pot-(body|rim)$/},{aliases:['foliage','leaves','leaf'],requirement:'Foliage',targets:/^(leaf-|vein-)/}],
 clock:[{aliases:['clock face','face','dial'],requirement:'Clock face',targets:/^face$/},{aliases:['hour hand'],requirement:'Hour hand',targets:/^hour$/},{aliases:['minute hand'],requirement:'Minute hand',targets:/^minute$/}],
 bulb:[{aliases:['bulb glass','glass'],requirement:'Bulb glass',targets:/^glass$/},{aliases:['screw base','base','socket'],requirement:'Screw base',targets:/^thread-body$/},{aliases:['filament'],requirement:'Filament',targets:/^filament$/}],
 satellite:[{aliases:['solar panels','solar panel','panels','panel'],requirement:'Solar panel',targets:/^(left|right)-cells$/},{aliases:['antenna dish','antenna','dish'],requirement:'Antenna',targets:/^dish(-face)?$/}],
};
type AssignedPart={rule:PartColorRule;accent:Accent};
type Geometry={clockTime?:[number,number,number];leafCount?:number;lensScale?:number;humanPose?:HumanPose};
type Brief={subject:Subject;accent:Accent;partColors:readonly AssignedPart[];geometry:Geometry;shadow:boolean;modern:boolean;prompt:string;};
const synonyms:Record<Subject,RegExp>={camera:/\b(camera|photographic camera)\b/i,rocket:/\b(rocket|spaceship|spacecraft)\b/i,plant:/\b(plant|houseplant|potted plant)\b/i,clock:/\b(clock|wall clock)\b/i,bulb:/\b(light bulb|lightbulb|bulb)\b/i,satellite:/\b(satellite|space satellite)\b/i,
 person:/\b(person|human figure|human|figure)\b/i,tree:/\btree\b/i,mountain:/\b(mountain|mountains|mountain peak)\b/i,wave:/\b(ocean wave|sea wave|waves|wave|ocean)\b/i,sun:/\bsun\b/i,cloud:/\b(rain cloud|rainy cloud|storm cloud|cloud with rain|clouds|cloud|cumulus)\b/i,
 city:/\b(city skyline|skyline|cityscape|city|buildings|building)\b/i,house:/\b(houses|house|home|cottages|cottage)\b/i,bridge:/\b(bridges|bridge)\b/i,factory:/\bfactory\b/i,car:/\b(car|automobile|vehicle)\b/i,train:/\b(train|locomotive)\b/i,
 boat:/\b(boat|sailboat|yacht)\b/i,airplane:/\b(airplane|aeroplane|aircraft|plane|jet)\b/i,book:/\bbook\b/i,smartphone:/\b(smartphone|mobile phone|cellphone|phone)\b/i,laptop:/\b(laptop|notebook computer|computer)\b/i,
 coin:/\b(coins|coin|money)\b/i,chart:/\b(bar chart|bar graph|chart|graph)\b/i,heart:/\bheart\b/i,globe:/\b(globe|planet earth|earth|world)\b/i,gear:/\b(gears|gear|cogwheel|cog)\b/i,
 farm:/\b(farm|farmland|farmhouse|barn)\b/i,brain:/\bbrain\b/i,shield:/\b(shield|crest shield)\b/i,speech:/\b(speech bubble|chat bubble|speech balloon)\b/i,
 pin:/\b(map pin|location pin|map marker)\b/i,magnifier:/\b(magnifying glass|magnifier)\b/i,key:/\b(key|door key)\b/i,trophy:/\b(trophy|cup trophy|winner cup)\b/i,river:/\b(rivers|river|streams|stream)\b/i,
 elephant:/\b(elephant|elephants)\b/i,
 bird:/\b(bird|birds|songbird)\b/i,
 deer:/\b(deer|stag|doe)\b/i,
 butterfly:/\b(butterfly|butterflies)\b/i,
 giraffe:/\b(giraffe|giraffes)\b/i,
 tiger:/\b(tiger|tigers)\b/i,
 whale:/\b(whale|whales)\b/i,
 eagle:/\b(eagle|eagles)\b/i,
 fish:/\b(fish|fishes)\b/i,
 bee:/\b(bee|bees|honeybee)\b/i,
 snake:/\b(snake|snakes|cobra)\b/i,
 cow:/\b(cow|cows|cattle)\b/i,
 goat:/\b(goat|goats)\b/i,
 horse:/\b(horse|horses)\b/i,
 monkey:/\b(monkey|monkeys)\b/i,
 camel:/\b(camel|camels)\b/i,
 woman:/\b(woman|women|lady)\b/i,
 child:/\b(child|children|kid|boy|girl)\b/i,
 elderly:/\b(elderly|elderly person|old man|old woman|senior)\b/i,
 farmer:/\b(farmer|farmers)\b/i,
 doctor:/\b(doctor|doctors|physician)\b/i,
 teacher:/\b(teacher|teachers)\b/i,
 fisherman:/\b(fisherman|fishermen|fisher)\b/i,
 worker:/\b(worker|workers|labourer|laborer)\b/i,
 scientist:/\b(scientist|scientists|researcher)\b/i,
 volcano:/\b(volcano|volcanoes|volcanic eruption)\b/i,
 glacier:/\b(glacier|glaciers|iceberg)\b/i,
 waterfall:/\b(waterfall|waterfalls)\b/i,
 desert:/\b(desert|deserts|dunes)\b/i,
 coral:/\b(coral reef|reef)\b|\bcoral\b(?![-\s](?:red|pink|orange|colou?r|vegetation|grasses|grass|shrubs|reeds|flowers|tone|hue))/i,
 dna:/\b(dna|dna helix|double helix)\b/i,
 atom:/\b(atom|atoms|atomic)\b/i,
 virus:/\b(virus|viruses|bacteria|germ)\b/i,
 telescope:/\b(telescope|telescopes)\b/i,
 microscope:/\b(microscope|microscopes)\b/i,
 dam:/\b(dam|dams|hydroelectric dam)\b/i,
 windturbine:/\b(wind turbine|wind turbines|windmill)\b/i,
 solarpanel:/\b(solar panel|solar panels|solar power)\b/i,
 oilrig:/\b(oil rig|oil rigs|oil platform)\b/i,
 submarine:/\b(submarine|submarines)\b/i,
 lighthouse:/\b(lighthouse|lighthouses)\b/i,
 balloon:/\b(balloon|hot air balloon|hot-air balloon|balloons)\b/i,
 drone:/\b(drone|drones)\b/i,
 robot:/\b(robot|robots)\b/i,
 temple:/\b(temple|temples|ancient temple|ruins)\b/i,
 pyramid:/\b(pyramid|pyramids)\b/i,
 hut:/\b(hut|huts|village hut|thatched hut)\b/i,
 rickshaw:/\b(rickshaw|rickshaws|auto rickshaw)\b/i,
 bullockcart:/\b(bullock cart|bullock carts|ox cart)\b/i,
 fishingboat:/\b(fishing boat|fishing boats)\b/i,
 teagarden:/\b(tea garden|tea gardens|tea plantation)\b/i,
 ricepaddy:/\b(rice paddy|rice paddies|paddy field)\b/i,
 flood:/\b(flood|floods|flooded village|flooding)\b/i,
 drought:/\b(drought|droughts|cracked earth|dry land)\b/i,
 wildfire:/\b(wildfire|wildfires|forest fire)\b/i,
 earthquake:/\b(earthquake|earthquakes)\b/i,
 crowd:/\b(crowd|crowds|protest crowd|protesters)\b/i,
 parliament:/\b(parliament|parliament building)\b/i,
 court:/\b(court|courtroom|gavel|courthouse)\b/i,
 hospital:/\b(hospital|hospitals)\b/i,
 bazaar:/\b(bazaar|bazaars|market|markets)\b/i,
 vault:/\b(vault|bank vault|vaults)\b/i,
 crash:/\b(crash|stock crash|market crash|crashing chart)\b/i,
 hourglass:/\b(hourglass|hourglasses|sand timer)\b/i,
 domino:/\b(domino|dominoes|domino effect)\b/i,
 puzzle:/\b(puzzle|puzzle piece|jigsaw)\b/i,
 magnet:/\b(magnet|magnets)\b/i,
 anchor:/\b(anchor|anchors)\b/i,
 crown:/\b(crown|crowns)\b/i,
 mask:/\b(mask|masks)\b/i,
 scales:/\b(scales|balance scales|weighing scales|justice scales)\b/i};
// Grammar covers subject, palette, style and background. Some detailed named features
// are inherent in a subject, but unsupported residual clauses are not silently accepted.
const words=new Set('a an the create make draw design render illustration graphic vector polished professional detailed high quality high-end realistic smooth clean modern vintage retro large big small tall of in with on and style colored colour color transparent background no text editable parts individually all soft shadow without shadows isolated standalone showing set compact'.split(' '));
const details:Record<Subject,string[]>={
 camera:'camera photographic rounded metal metallic body leather grip layered optical lens colored reflections reflection shutter release viewfinder exposure dial compact'.split(' '),
 rocket:'rocket spaceship spacecraft space launch nose cone fins fin exhaust flame flames window porthole'.split(' '),
 plant:'plant houseplant potted pot ceramic leaves leaf foliage stems stem'.split(' '),
 clock:'clock wall analog round hands hand hour minute second markers face dial'.split(' '),
 bulb:'light bulb lightbulb glass glowing filament screw base socket incandescent'.split(' '),
 satellite:'satellite space solar panels panel antenna dish receiver metallic body solar-powered'.split(' '),
 person:'person human figure man woman standing smiling happy wearing shirt trousers pants shoes shoe hair arms arm legs leg head face eyes eye cheeks cheek belt'.split(' '),
 tree:'tree trunk branches branch leaves leaf canopy foliage fruit fruits apples apple oak roots root'.split(' '),
 mountain:'mountain mountains peak peaks summit summits snow snowy snowcap alpine rocky rocks rock pine pines foothills foothill trail trees'.split(' '),
 wave:'wave waves ocean sea water foam foamy crest curl curling spray surf splashing splash'.split(' '),
 sun:'sun sunshine sunny sunlight solar rays ray glowing glow bright sparkles sparkle warm'.split(' '),
 cloud:'cloud clouds rain rainy storm lightning thunder raindrops raindrop drops drop droplets droplet grey gray'.split(' '),
 city:'city skyline cityscape buildings building skyscrapers skyscraper towers tower windows window urban downtown rooftops rooftop antenna street'.split(' '),
 house:'house home cottage roof chimney door windows window garden bush bushes path walls wall cozy'.split(' '),
 bridge:'bridge suspension cables cable towers tower deck river water span steel crossing over across'.split(' '),
 factory:'factory industrial chimney smokestack smoke windows window roof manufacturing warehouse'.split(' '),
 car:'car automobile vehicle sedan wheels wheel windows window headlights headlight doors door sleek driving'.split(' '),
 train:'train locomotive railway railroad tracks track wheels wheel windows window passenger electric pantograph'.split(' '),
 boat:'boat sailboat yacht sails sail mast hull flag sea water sailing floating'.split(' '),
 airplane:'airplane aeroplane aircraft plane jet wings wing tail engines engine windows window fuselage nose flying flight sky'.split(' '),
 book:'book open pages page cover bookmark reading story novel textbook text lines line illustration'.split(' '),
 smartphone:'smartphone phone mobile cellphone screen touchscreen apps app icons icon display device'.split(' '),
 laptop:'laptop computer notebook screen keyboard display trackpad device'.split(' '),
 coin:'coin coins money golden currency stack stacked star emblem shiny shine'.split(' '),
 chart:'chart graph bar bars rising growth trend data axis axes statistics analytics increasing upward arrow line'.split(' '),
 heart:'heart love health pulse heartbeat ecg medical care beating badge'.split(' '),
 globe:'globe earth world planet continents continent land sea seas map countries country stand meridian'.split(' '),
 gear:'gear gears cog cogwheel teeth tooth mechanical machinery settings engineering rotating machine industrial'.split(' '),
 farm:'farm farmland farmhouse barn field fields crops crop rows row soil fence fences hay wheat rice paddy harvest rural countryside'.split(' '),
 brain:'brain mind thinking thought thoughts memory intelligence neural neurons neuron folds fold pink'.split(' '),
 shield:'shield crest protection protective safety defense defence emblem star border guard'.split(' '),
 speech:'speech chat bubble balloon talk talking conversation message dots dot tail'.split(' '),
 pin:'map location pin marker place destination point ring centre center'.split(' '),
 magnifier:'magnifying glass magnifier lens handle search searching zoom rim reflection'.split(' '),
 key:'key door golden ring bow teeth tooth shaft unlock lock'.split(' '),
 trophy:'trophy cup winner winning award champion gold handles handle stem base star laurel'.split(' '),
 river:'river stream water banks bank flowing flow reeds reed stones stone trees tree hills hill bridge'.split(' '),
 elephant:'elephant illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 butterfly:'butterfly illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 deer:'deer illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 bird:'bird illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 giraffe:'giraffe illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 tiger:'tiger illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 whale:'whale illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 eagle:'eagle illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 fish:'fish illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 bee:'bee illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 snake:'snake illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 cow:'cow illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 goat:'goat illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 horse:'horse illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 monkey:'monkey illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 camel:'camel illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 woman:'woman illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 child:'child illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 elderly:'elderly illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 farmer:'farmer illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 doctor:'doctor illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 teacher:'teacher illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 fisherman:'fisherman illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 worker:'worker illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 scientist:'scientist illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 volcano:'volcano illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 glacier:'glacier illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 waterfall:'waterfall illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 desert:'desert illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 coral:'coral illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 dna:'dna illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 atom:'atom illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 virus:'virus illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 telescope:'telescope illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 microscope:'microscope illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 dam:'dam illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 windturbine:'wind turbine illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 solarpanel:'solar panel illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 oilrig:'oil rig illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 submarine:'submarine illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 lighthouse:'lighthouse illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 balloon:'balloon illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 drone:'drone illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 robot:'robot illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 temple:'temple illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 pyramid:'pyramid illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 hut:'hut illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 rickshaw:'rickshaw illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 bullockcart:'bullock cart illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 fishingboat:'fishing boat illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 teagarden:'tea garden illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 ricepaddy:'rice paddy illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 flood:'flood illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 drought:'drought illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 wildfire:'wildfire illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 earthquake:'earthquake illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 crowd:'crowd illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 parliament:'parliament illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 court:'court illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 hospital:'hospital illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 bazaar:'bazaar illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 vault:'vault illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 crash:'crash illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 hourglass:'hourglass illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 domino:'domino illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 puzzle:'puzzle illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 magnet:'magnet illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 anchor:'anchor illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 crown:'crown illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 mask:'mask illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' '),
 scales:'scales illustrated scene detailed layered standing walking sitting flying swimming erupting melting flowing growing protesting working pointing carrying wearing holding smiling happy old young big small tall ancient modern rural urban coastal mountain river sea ocean sky field village city night sunset sunrise rain storm water ground trees people crowd'.split(' ')
};
export function interpretVectorPrompt(prompt:string):Brief{
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>500)throw Error('Enter a short illustration prompt.');
 const normalized=prompt.normalize('NFKC').toLowerCase().replace(/[–—]/g,'-');
 if(/[^a-z0-9#\s.,!?;:'’()-]/i.test(normalized))throw Error('Offline prompt grammar currently accepts English text only.');
 let matched=(Object.keys(synonyms) as Subject[]).filter(s=>synonyms[s].test(normalized));
 if(matched.length===2&&matched.includes('satellite')&&matched.includes('solarpanel'))matched=['satellite'];
 if(matched.length===2&&matched.includes('fishingboat')&&matched.includes('boat'))matched=['fishingboat'];
 if(matched.length===2&&matched.includes('bridge')&&matched.includes('river')&&/\bbridge\b[^.]*\b(?:over|across)\b[^.]*\briver\b/.test(normalized))matched=['bridge'];
 if(matched.length===2&&matched.includes('drought')&&matched.includes('globe')&&/\b(?:cracked earth|dry land)\b/.test(normalized))matched=['drought'];
 if(matched.length===2&&matched.includes('parliament')&&matched.includes('city')&&/\bparliament building\b/.test(normalized))matched=['parliament'];
 if(matched.length===2&&matched.includes('crash')&&matched.includes('bazaar')&&/\bmarket crash\b/.test(normalized))matched=['crash'];
 if(matched.length===2&&matched.includes('speech')&&matched.includes('balloon')&&/\bspeech balloon\b/.test(normalized))matched=['speech'];
 if(matched.length!==1)throw Error('Choose a supported subject (105 families incl. animals, people, uncommon documentary subjects); unsupported subjects are never substituted.');
 const subject=matched[0];
 // Do not silently ignore explicit exclusions or arbitrary style requests.
 let residual=normalized.replace(/\b(?:no text|transparent background|without (?:a )?shadow|no shadows?)\b/g,'');
 if(/\b(?:without|no|not|except)\b/.test(residual))throw Error('That exclusion is not supported by the offline planner yet.');
 const geometry:Geometry={};
 if(subject==='person'){
  residual=residual.replace(/\b(walking|running|reaching upward)(?:\s+(left|right))?\b/g,(_all,action:string,direction:string|undefined)=>{
   if(geometry.humanPose)throw Error('Choose one human action per drawing.');
   geometry.humanPose={action:action==='reaching upward'?'reaching':action as HumanPose['action'],facing:direction==='left'?'left':'right'};
   return '';
  });
 }
 // Numerical directives (main) are applied to real editable geometry. Invalid or
 // repeated directives are rejected rather than producing a default illustration.
 if(subject==='clock')residual=residual.replace(/\b(?:showing|set to|at)\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\b/g,(_all,h,m,s)=>{
  const time:[number,number,number]=[Number(h),Number(m),Number(s??0)];
  if(time[0]>23||time[1]>59||time[2]>59||geometry.clockTime)throw Error('Specify one valid clock time (HH:MM or HH:MM:SS).');
  geometry.clockTime=time;return '';
 });
 if(subject==='plant')residual=residual.replace(/\b(\d+)\s+leaves\b/g,(_all,n)=>{
  const count=Number(n);
  if(![3,5,7,9].includes(count)||geometry.leafCount!==undefined)throw Error('Choose one leaf count: 3, 5, 7 or 9.');
  geometry.leafCount=count;return 'leaves';
 });
 if(subject==='camera')residual=residual.replace(/\b(compact|large)\s+(?:optical\s+)?lens\b/g,(_all,size)=>{
  if(geometry.lensScale!==undefined)throw Error('Choose one lens size.');
  geometry.lensScale=size==='compact'?.80:1.10;return 'lens';
 });
 const rules=partColorRules[subject]??[],partColors:AssignedPart[]=[];
 const aliases=rules.flatMap(rule=>rule.aliases).sort((a,b)=>b.length-a.length);
 const colorToken='(?:#[0-9a-f]{6}|\\b(?:'+Object.keys(colors).join('|')+')\\b)';
 const basePrompt=aliases.length?residual.replace(new RegExp('('+colorToken+')\\s+('+aliases.map(a=>a.replace(/ /g,'\\s+')).join('|')+')\\b','g'),(_match,color:string,part:string)=>{
  const rule=rules.find(r=>r.aliases.includes(part.replace(/\s+/g,' ')))!;
  const rgb=color.startsWith('#')?color:colors[color];
  const previous=partColors.find(p=>p.rule===rule);
  if(previous&&previous.accent.base!==rgb)throw Error('A required part cannot have two conflicting colors.');
  if(!previous)partColors.push({rule,accent:palette(rgb)});
  return part;
 }):residual;
 const hexColors=basePrompt.match(/#[0-9a-f]{6}\b/g)??[];
 const named=Object.keys(colors).filter(c=>new RegExp('\\b'+c+'\\b').test(basePrompt));
 const selected=[...new Set([...hexColors,...named.map(c=>colors[c])])];
 if(selected.length>1)throw Error('Use one main accent and explicitly name each separately colored supported part.');
 if(/\b(?:background)\b/.test(residual))throw Error('Only a transparent background is currently supported.');
 // Round 5: every word of a multi-word subject name is inherent
 // detail ("hot air balloon", "windmill", "double helix", plurals
 // like "elephants") — derive them from the synonym pattern itself
 // so no 105 subject name can reject its own words. Drawings and
 // all other grammar are unchanged.
 const subjectWords=synonyms[subject].source.match(/[a-z]+(?:-[a-z]+)?/g)??[];
 const allowed=new Set([...words,...details[subject],...subjectWords,...Object.keys(colors)]);
 const check=basePrompt.replace(/#[0-9a-f]{6}\b/g,'').match(/[a-z]+(?:-[a-z]+)?|\d+/g)??[];
 const unsupported=check.filter(w=>!allowed.has(w));
 if(unsupported.length)throw Error('Unsupported prompt detail: '+[...new Set(unsupported)].slice(0,5).join(', ')+'. No substitute drawing was generated.');
 const defaults:Record<Subject,string>={camera:colors.teal,rocket:colors.red,plant:colors.green,clock:colors.blue,bulb:colors.gold,satellite:colors.blue,person:colors.teal,tree:colors.green,mountain:colors.blue,wave:colors.blue,sun:colors.yellow,cloud:colors.blue,city:colors.blue,house:colors.red,bridge:colors.teal,factory:colors.orange,car:colors.red,train:colors.blue,boat:colors.teal,airplane:colors.blue,book:colors.purple,smartphone:colors.teal,laptop:colors.blue,coin:colors.gold,chart:colors.green,heart:colors.red,globe:colors.blue,gear:colors.teal,farm:colors.green,brain:colors.pink,shield:colors.blue,speech:colors.teal,pin:colors.red,magnifier:colors.blue,key:colors.gold,trophy:colors.gold,river:colors.blue,elephant:colors.blue,bird:colors.teal,deer:colors.orange,butterfly:colors.purple,giraffe:colors.orange,tiger:colors.orange,whale:colors.blue,eagle:colors.orange,fish:colors.teal,bee:colors.yellow,snake:colors.green,cow:colors.red,goat:colors.orange,horse:colors.orange,monkey:colors.green,camel:colors.orange,woman:colors.pink,child:colors.yellow,elderly:colors.purple,farmer:colors.green,doctor:colors.teal,teacher:colors.purple,fisherman:colors.blue,worker:colors.orange,scientist:colors.teal,volcano:colors.red,glacier:colors.blue,waterfall:colors.blue,desert:colors.orange,coral:colors.pink,dna:colors.purple,atom:colors.blue,virus:colors.green,telescope:colors.purple,microscope:colors.teal,dam:colors.blue,windturbine:colors.teal,solarpanel:colors.blue,oilrig:colors.orange,submarine:colors.yellow,lighthouse:colors.red,balloon:colors.red,drone:colors.teal,robot:colors.silver,temple:colors.orange,pyramid:colors.gold,hut:colors.green,rickshaw:colors.yellow,bullockcart:colors.orange,fishingboat:colors.teal,teagarden:colors.green,ricepaddy:colors.green,flood:colors.blue,drought:colors.orange,wildfire:colors.red,earthquake:colors.orange,crowd:colors.red,parliament:colors.blue,court:colors.purple,hospital:colors.teal,bazaar:colors.orange,vault:colors.gold,crash:colors.red,hourglass:colors.gold,domino:colors.purple,puzzle:colors.teal,magnet:colors.red,anchor:colors.blue,crown:colors.gold,mask:colors.purple,scales:colors.gold};
 return {subject,accent:palette(selected[0]??defaults[subject]),partColors,geometry,shadow:!/(?:without (?:a )?shadow|no shadows?)/.test(normalized),modern:/\bmodern\b/.test(normalized),prompt:prompt.trim()};
}
class Drawing {
 commands:VectorDrawingInstruction[]=[];
 constructor(readonly brief:Brief){}
 box(id:string,name:string,x:number,y:number,w:number,h:number,r:number,fill:string,style:Partial<Paint>={}){
  this.commands.push({kind:'primitive',id,name,shape:{kind:'rectangle',x,y,width:w,height:h,radius:r},style:baseStyle(fill,style)});
 }
 oval(id:string,name:string,x:number,y:number,w:number,h:number,fill:string,style:Partial<Paint>={}){
  this.commands.push({kind:'primitive',id,name,shape:{kind:'ellipse',x,y,width:w,height:h},style:baseStyle(fill,style)});
 }
 path(id:string,name:string,nodes:VectorNode[],fill:string,style:Partial<Paint>={}){
  this.commands.push({kind:'path',path:{pathId:id,name,nodes,closed:true,...baseStyle(fill,style)}});
 }
 poly(id:string,name:string,points:[number,number][],fill:string,style:Partial<Paint>={}){
  this.path(id,name,points.map(([x,y])=>({x,y})),fill,style);
 }
 stroke(id:string,name:string,nodes:VectorNode[],color:string,width:number){
  this.commands.push({kind:'path',path:{pathId:id,name,nodes,closed:false,...baseStyle('none',{stroke:color,width})}});
 }
 addPath(path:VectorPath){this.commands.push({kind:'path',path:structuredClone(path)});}
 shadow(x:number,y:number,w:number,h:number){
  if(this.brief.shadow){
   // One flat ground ellipse (Phase 9): no soft stacked 3D shadow.
   this.oval('ground-shadow','Ground shadow',x,y,w,h,'#152e3b',{appearance:{opacity:.16}});
  }
 }
}

/** ---- Flat style pass (Phase 9 owner correction) ----
 * Output was reading somewhat like a 3D model. This is vector art
 * illustration, not 3D art: solid flat fills, at most one flat shade tone
 * per shape (the family's own shade/detail paths, kept flat), no glossy
 * highlight washes, no multi-stop gradient volume modelling, no rim-light
 * effect, no soft drop shadows. Depth comes only from layering, scale and
 * contrast, like flat explainer illustration. Animatable layer count is
 * kept through detail/part layers (paths + flat fill/edge paints), not
 * volumetric grading. This overrides the earlier deep-grading look. */
const isHex=(c:unknown):c is string=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c);
const commandBox=(command:VectorDrawingInstruction):[number,number]=>{
 if(command.kind==='primitive')return [command.shape.width,command.shape.height];
 const xs=command.path.nodes.map(n=>n.x),ys=command.path.nodes.map(n=>n.y);
 return [Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)];
};
/** Glossy/volume washes that imply 3D modelling; removed outright.
 * Small eye glints and named parts like "Lens rim" are flat detail, kept. */
const GLOSS_WASH=/highlight|gloss|rim light|shine|reflection|haze|vignette|glow/i;
const OVERLAY_NAME=/shadow|shade|foam|sparkle|stripe|silhouette|grade/i;
const saturation=(c:string)=>{if(!isHex(c))return 0;const v=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255);
 const max=Math.max(...v),min=Math.min(...v);return max===0?0:(max-min)/max;};
/** Flat fill: the designer's named fill colour when present (the shape's
 * true colour identity), else the gradient's deep endpoint/last stop. */
const flatGradientColor=(g:NonNullable<Paint['gradient']>):string=>
 'stops' in g?g.stops[g.stops.length-1].color:g.to;
function flatBaseColor(style:Paint):string|null{
 if(isHex(style.fill))return style.fill;
 if(style.paintStack){
  for(const entry of style.paintStack){
   if(entry.kind==='fill'&&isHex(entry.color))return entry.color;
   if(entry.kind==='gradient')return flatGradientColor(entry.gradient);
  }
 }
 if(style.gradient)return flatGradientColor(style.gradient);
 return null;
}
function flatStyle(name:string,style:Paint,area:number):Paint{
 const {shadow:_shadow,glow:_glow,innerShadow:_inner,gradient:_gradient,paintStack:_stack,...rest}=style;
 const opacity=style.appearance?.opacity??1;
 // Sky keeps its approved bright top colour as one solid flat fill.
 if(/^Background sky/.test(name)&&style.gradient)
  return {...rest,fill:'stops' in style.gradient?style.gradient.stops[0].color:style.gradient.from,stroke:'none',width:0};
 const base=flatBaseColor(style);
 if(!base||!isHex(base))return {...rest,fill:style.fill,stroke:style.stroke,width:style.width};
 // Shade/shadow/detail overlays stay as one flat tone at their opacity.
 if(OVERLAY_NAME.test(name)||opacity<.85)
  return {...rest,fill:base,stroke:style.stroke,width:style.width};
 const stack:NonNullable<Paint['paintStack']>=[{kind:'fill',color:base}];
 if(isHex(style.stroke)&&style.width>0)
  stack.push({kind:'stroke',stroke:style.stroke,width:style.width,...(style.strokeStyle?{strokeStyle:style.strokeStyle}:{})});
 else
  // Flat edge paint on every shape: a detail layer, not volume modelling.
  stack.push({kind:'stroke',stroke:mix(base,'#102433',.45),width:area>2600?1.6:1.1,strokeStyle:{opacity:.24,join:'round'}});
 return {...rest,fill:'none',stroke:'none',width:0,paintStack:stack};
}
/** Flatten every command in a drawing, in place: solid fills only,
 * glossy washes removed, detail/part layers preserved for animation. */
function applyGradingLayers(d:Drawing){
 // Glossy washes become one flat pale tone shape in the part's own colour
 // (flat illustration highlight), preserving detail/part layer count.
 // Near-invisible pure white washes are removed outright.
 const partBase=new Map<string,string>();
 for(const command of d.commands){
  const name=command.kind==='primitive'?command.name:command.path.name;
  const style=(command.kind==='primitive'?command.style:command.path) as Paint;
  if(!GLOSS_WASH.test(name)){
   const base=flatBaseColor(style);
   if(base&&isHex(base))partBase.set(name.split(' / ')[0],base);
   continue;
  }
  const [w,h]=commandBox(command);
  if(w*h<4000)continue; // tiny flat detail (eye glint) stays
  const opacity=style.appearance?.opacity??1;
  if(style.fill==='#ffffff'&&opacity<.2){(command as {name?:string}).name='__remove__';
   if(command.kind==='path')command.path.name='__remove__';continue;}
  const base=partBase.get(name.split(' / ')[0]);
  const flat=base?mix(base,'#ffffff',.42):'#eef4fa';
  if(command.kind==='primitive')command.style={fill:flat,stroke:'none',width:0};
  else{const {name:n,nodes,closed,contours,fillRule,pathId}=command.path;
   command.path={name:n,nodes,closed,...(contours?{contours}:{}),...(fillRule?{fillRule}:{}),
    ...(pathId?{pathId}:{}),fill:flat,stroke:'none',width:0};}
 }
 d.commands=d.commands.filter(command=>
  (command.kind==='primitive'?command.name:command.path.name)!=='__remove__');
 for(const command of d.commands){
  const [w,h]=commandBox(command),area=w*h;
  if(command.kind==='primitive'){
   if(command.shape.kind==='ellipse'||command.shape.kind==='rectangle')
    command.style=flatStyle(command.name,command.style,area);
  }else if(command.path.closed){
   const {name,nodes,closed,contours,fillRule,pathId,...style}=command.path;
   command.path={name,nodes,closed,...(contours?{contours}:{}),...(fillRule?{fillRule}:{}),
    ...(pathId?{pathId}:{}),...flatStyle(name,style as Paint,area)};
  }
 }
}
/** Count of animatable layers in a graphic (detail/part paths + flat paints). */
export function vectorLayerCount(graphic:{paths:readonly {paintStack?:readonly unknown[]}[]}):number{
 return graphic.paths.reduce((n,p)=>n+(p.paintStack?.length??1),0);
}

function camera(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent,r=d.brief.modern?27:54;
 d.shadow(155,750,690,50);
 d.box('body-side','Camera body / side',162,322,700,410,r,a.dark,{gradient:grad(a.dark,'#152734',0)});
 d.box('body','Camera body',139,300,700,410,r,a.base,{gradient:grad(a.light,a.base,94)});
 d.box('top','Metal top plate',139,300,700,118,Math.min(r,42),'#d6e4dc',{gradient:grad('#fcf5e1','#9eb8b4',95)});
 d.box('bottom','Metal bottom plate',139,650,700,60,Math.min(r,30),a.base,{gradient:grad(a.light,a.dark)});
 d.box('grip','Leather grip',157,412,664,235,24,'none',{paintStack:[{kind:'gradient',gradient:grad('#294855','#182d39')},{kind:'pattern',opacity:.17,pattern:{type:'dots',size:12,angle:0,weight:14,foreground:'#d0e4d9',background:'none'}}]});
 d.box('grip-edge','Grip edge',790,429,10,202,5,a.base);
 d.box('finder-housing','Viewfinder housing',385,231,202,84,20,'#b8cfbf',{gradient:grad('#e3ecd8','#83a7a4')});
 d.box('finder','Viewfinder frame',427,252,115,42,8,'#204451');
 d.box('finder-glass','Viewfinder / glass',438,260,93,26,5,'#6bada6',{gradient:grad('#8edbc6','#203b59',32)});
 d.box('shutter-collar','Shutter collar',642,268,112,36,8,'#4e7276',{gradient:grad('#c4d5cb','#416771')});
 d.oval('shutter','Shutter release',664,253,68,30,'#efc77c',{gradient:grad('#ffebba','#b27e38')});
 d.box('dial-base','Exposure dial',200,264,126,45,9,'#32545b',{gradient:grad('#88a9a2','#2c5056')});
 d.oval('dial','Exposure dial / rim',200,253,126,26,'#dfe8d0',{gradient:grad('#faf6db','#87a6a1')});
 for(let i=0;i<5;i++)d.box('dial-groove-'+i,'Dial groove '+i,216+i*21,279,3,19,1.5,'#a4c1b3');
 d.box('rangefinder','Rangefinder',183,331,124,52,13,'#263f47');
 d.box('rangefinder-glass','Rangefinder / glass',192,339,106,36,9,'#7fafa7',{gradient:grad('#c0e0bb','#214b62',75)});
 d.oval('lens-mount','Optical lens / mount',266,340,407,407,'#9bbdb1',{gradient:grad('#f1e9cc','#476f70',116),shadow:{color:'#081a24',offsetX:12,offsetY:12,blur:12,opacity:.45}});
 d.oval('lens-ring','Optical lens / ring',286,360,366,366,'#162f3b',{gradient:grad('#526c73','#122630')});
 d.oval('lens-ridge','Optical lens / ridge',306,380,326,326,'#94b0ac',{gradient:grad('#e0e8d5','#3c666e')});
 d.oval('lens-inner','Optical lens / inner ring',319,393,300,300,'#16303f',{gradient:grad('#354e57','#0d2633')});
 d.oval('lens-glass','Optical lens / glass',338,412,262,262,'#377d8d',{gradient:{kind:'radial',centerX:32,centerY:22,radius:85,stops:[{offset:0,color:'#b1e7c3'},{offset:.38,color:'#418b9c'},{offset:.7,color:'#203b65'},{offset:1,color:'#102633'}]}});
 d.oval('lens-core','Optical lens / aperture',402,476,132,132,'#17354f',{gradient:grad('#4c8198','#101f3b')});
 d.path('reflection','Optical lens / reflection',[{x:366,y:510,out:[371,449]},{x:450,y:433,in:[410,431],out:[480,431]},{x:492,y:446,in:[495,438],out:[461,451]},{x:390,y:510,in:[417,465],out:[374,533]}],'#c3edcb',{appearance:{opacity:.55}});
 d.oval('highlight','Optical lens / highlight',399,460,37,21,'#eff8dc',{appearance:{opacity:.8}});
 d.oval('lower-reflection','Optical lens / lower reflection',524,600,35,17,'#7bd2c6');
 const lensScale=d.brief.geometry.lensScale??1;
 if(lensScale!==1){
  const ids=/^(lens-|reflection$|highlight$|lower-reflection$|detail-focus-tick-)/,cx=469.5,cy=543.5;
  const point=(x:number,y:number):[number,number]=>[cx+(x-cx)*lensScale,cy+(y-cy)*lensScale];
  for(const c of d.commands){
   if(c.kind==='primitive'&&ids.test(c.id)&&(c.shape.kind==='ellipse'||c.shape.kind==='rectangle')){
    [c.shape.x,c.shape.y]=point(c.shape.x,c.shape.y);c.shape.width*=lensScale;c.shape.height*=lensScale;
   }else if(c.kind==='path'&&ids.test(c.path.pathId??'')){
    c.path.nodes=c.path.nodes.map(n=>{const [x,y]=point(n.x,n.y);return {...n,x,y,...(n.in?{in:point(...n.in)}:{}),...(n.out?{out:point(...n.out)}:{})};});
   }
  }
 }
 return [{name:'Camera body',colors:[a.base],minSpan:600},{name:'Optical lens',minPaths:7,minSpan:360*lensScale},{name:'Shutter release'}];
}
function rocket(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(310,875,380,35);
 d.path('fin-left','Fin / left',[{x:386,y:550,out:[330,570]},{x:273,y:755,in:[291,642]},{x:393,y:700},{x:454,y:600}],'#334c68',{gradient:grad(a.light,a.dark,20)});
 d.path('fin-right','Fin / right',[{x:614,y:550,out:[670,570]},{x:727,y:755,in:[709,642]},{x:607,y:700},{x:546,y:600}],a.dark,{gradient:grad(a.base,a.dark,160)});
 d.poly('fin-left-inset','Fin / left bevel',[[374,580],[304,706],[388,671],[406,612]],a.light,{appearance:{opacity:.66}});
 d.poly('fin-right-inset','Fin / right bevel',[[626,580],[696,706],[612,671],[594,612]],a.light,{appearance:{opacity:.37}});
 d.path('flame-outer','Exhaust flame / outer',[{x:420,y:718,out:[385,794]},{x:500,y:860,in:[430,810],out:[570,810]},{x:580,y:718,in:[615,794]}],'#e77c37',{gradient:grad('#fff0ac','#df632b')});
 d.path('flame-inner','Exhaust flame / inner',[{x:464,y:731,out:[445,769]},{x:500,y:815,in:[470,790],out:[530,790]},{x:536,y:731,in:[555,769]}],'#fff2a1',{gradient:grad('#fff9d6','#f5b64c')});
 d.box('nozzle','Engine nozzle',411,677,178,59,18,'#354858',{gradient:grad('#8cabb6','#263e53',0)});
 d.path('fuselage','Rocket body',[{x:500,y:126,out:[450,168],in:[550,168]},{x:390,y:293,in:[408,231],out:[369,335]},{x:359,y:397,out:[350,532]},{x:411,y:685,in:[370,639]},{x:589,y:685},{x:641,y:397,in:[650,532]},{x:610,y:293,in:[631,335],out:[592,231]}],'#e2eaf0',{gradient:grad('#fcf9ea','#8ba8b9',0)});
 d.path('nose','Nose cone',[{x:500,y:126,out:[450,168],in:[550,168]},{x:390,y:293,in:[408,231]},{x:610,y:293,out:[592,231]}],a.base,{gradient:grad(a.light,a.base,0)});
 d.box('trim','Rocket body / accent band',397,631,206,28,12,a.base,{gradient:grad(a.light,a.dark,0)});
 d.oval('porthole-rim','Porthole / rim',409,342,182,182,'#546c80',{gradient:grad('#dce5e8','#42556d',112)});
 d.oval('porthole-gasket','Porthole / gasket',424,357,152,152,'#183b55');
 d.oval('porthole-glass','Porthole / glass',436,369,128,128,'#549abe',{gradient:{kind:'radial',centerX:30,centerY:20,radius:85,stops:[{offset:0,color:'#d1f8ff'},{offset:.45,color:'#6cbbd9'},{offset:1,color:'#1b3d65'}]}});
 d.oval('porthole-glint','Porthole / glint',453,388,30,15,'#f7ffff',{appearance:{opacity:.78}});
 d.box('body-highlight','Rocket body / highlight',383,443,13,138,6,'#ffffff',{appearance:{opacity:.48}});
 d.box('service-panel','Rocket body / service panel',569,524,45,71,10,'#a1bdca',{gradient:grad('#d7e5e8','#8daebc',0)});
 for(let i=0;i<3;i++)d.box('service-slot-'+i,'Rocket body / panel slot '+i,579,536+i*16,25,5,2,'#637f92');
 for(let i=0;i<6;i++){
  const angle=i*Math.PI/3, x=500+83*Math.cos(angle)-3,y=433+83*Math.sin(angle)-3;
  d.oval('port-rivet-'+i,'Porthole / rivet '+i,x,y,6,6,'#d1e0e1');
 }
 d.poly('center-fin','Fin / centre',[[500,566],[541,690],[500,741],[459,690]],a.base,{gradient:grad(a.light,a.dark,0)});
 return [{name:'Rocket body',minPaths:2,minSpan:500},{name:'Nose cone',colors:[a.base]},{name:'Porthole',minPaths:3},{name:'Exhaust flame',minPaths:2}];
}
function plant(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(275,806,450,45);
 // Thin independent stems and compound-curved leaves with an editable central vein.
 const leaf=(id:string,tip:[number,number],base:[number,number],bend:number)=>{
  const [tx,ty]=tip,[bx,by]=base,dx=tx-bx,dy=ty-by,len=Math.hypot(dx,dy),px=-dy/len*bend,py=dx/len*bend;
  const mid:[number,number]=[(tx+bx)/2,(ty+by)/2];
  d.path('leaf-'+id,'Foliage / leaf '+id,[{x:bx,y:by,out:[bx+dx*.26+px,by+dy*.26+py]},{x:tx,y:ty,in:[tx-dx*.26+px,ty-dy*.26+py],out:[tx-dx*.26-px,ty-dy*.26-py]},{x:mid[0]-px*.75,y:mid[1]-py*.75,in:[mid[0]+dx*.2-px,mid[1]+dy*.2-py],out:[mid[0]-dx*.25-px,mid[1]-dy*.25-py]}],a.base,{gradient:grad(a.light,a.dark,45)});
  d.poly('vein-'+id,'Foliage / vein '+id,[[bx,by],[mid[0]+2,mid[1]],[tx,ty],[mid[0]-2,mid[1]]],a.light,{appearance:{opacity:.55}});
 };
 d.poly('stem-main','Stem / main',[[490,657],[502,208],[514,208],[511,657]],a.dark);
 d.poly('stem-left','Stem / left',[[498,583],[313,395],[321,385],[508,563]],a.dark);
 d.poly('stem-right','Stem / right',[[503,530],[683,344],[691,352],[511,551]],a.dark);
 const leafCount=d.brief.geometry.leafCount??5;
 leaf('top',[507,126],[507,398],82);
 leaf('upper-left',[266,229],[504,479],78);
 leaf('upper-right',[752,211],[511,451],78);
 if(leafCount>=5){leaf('left',[218,412],[503,606],72);leaf('right',[799,386],[508,591],73);}
 if(leafCount>=7){leaf('middle-left',[184,320],[500,538],58);leaf('middle-right',[816,297],[508,505],58);}
 if(leafCount>=9){leaf('lower-left',[245,537],[503,650],49);leaf('lower-right',[765,515],[508,633],49);}
 d.path('pot-body','Ceramic pot',[{x:305,y:630},{x:362,y:799,out:[384,818]},{x:638,y:799,in:[616,818]},{x:695,y:630}],'#bd744f',{gradient:grad('#ebaf86','#8c4b35',0)});
 d.oval('pot-rim','Ceramic pot / rim',296,596,408,74,'#d99668',{gradient:grad('#f5c398','#a35a3e')});
 d.oval('soil','Soil',326,610,348,42,'#42382d',{gradient:grad('#544d3e','#221f1a')});
 d.box('stem-front','Stem / front',496,584,14,46,5,a.dark);
 return [{name:'Foliage',minPaths:(d.brief.geometry.leafCount??5)*2,colors:[a.base]},{name:'Ceramic pot',minPaths:2,minSpan:300},{name:'Stem',minPaths:3}];
}
function clock(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(250,820,500,45);
 d.oval('frame','Clock frame',170,170,660,660,a.base,{gradient:grad(a.light,a.dark,125)});
 d.oval('frame-inset','Clock frame / inset',196,196,608,608,'#314456',{gradient:grad('#617789','#233848',125)});
 d.oval('face','Clock face',211,211,578,578,'#f0f0e6',{gradient:grad('#fffff6','#d3dfe3',115)});
 for(let i=0;i<12;i++){
  const theta=i*Math.PI/6,rx=Math.sin(theta),ry=-Math.cos(theta),r1=i%3===0?220:230,r2=260,w=i%3===0?7:3;
  d.poly('mark-'+i,'Hour marker / '+(i===0?12:i),[[500+rx*r1-ry*w,500+ry*r1+rx*w],[500+rx*r2-ry*w,500+ry*r2+rx*w],[500+rx*r2+ry*w,500+ry*r2-rx*w],[500+rx*r1+ry*w,500+ry*r1-rx*w]],'#334958');
 }
 const hand=(id:string,name:string,theta:number,length:number,w:number,fill:string)=>{
  const x=Math.sin(theta),y=-Math.cos(theta);d.poly(id,name,[[500-y*w,500+x*w],[500+x*length-y*w*.4,500+y*length+x*w*.4],[500+x*length+y*w*.4,500+y*length-x*w*.4],[500+y*w,500-x*w]],fill);
 };
 const time=d.brief.geometry.clockTime;
 hand('hour','Hour hand',time?((time[0]%12)+time[1]/60+time[2]/3600)*Math.PI/6:-Math.PI/3,145,13,'#2c3c4d');
 hand('minute','Minute hand',time?(time[1]+time[2]/60)*Math.PI/30:Math.PI/3,209,8,'#2c3c4d');
 hand('second','Second hand',time?time[2]*Math.PI/30:Math.PI*.83,231,3,a.base);
 d.oval('hub','Hand pivot',482,482,36,36,a.base,{gradient:grad(a.light,a.dark)});
 return [{name:'Clock frame',minPaths:2,colors:[a.base],minSpan:600},{name:'Hour marker',minPaths:12},{name:'Hour hand'},{name:'Minute hand'},{name:'Second hand'}];
}
function bulb(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(340,856,320,43);
 d.oval('contact','Screw base / contact',452,805,96,45,'#354654',{gradient:grad('#748793','#253441',0)});
 d.box('thread-body','Screw base',398,675,204,126,27,'#aebbc4',{gradient:grad('#f2f4f0','#697e8b',0)});
 for(let i=0;i<4;i++)d.box('thread-'+i,'Screw base / thread '+i,393,691+i*24,214,17,8,'#8297a2',{gradient:grad('#d4e1e4','#6d828e',0)});
 d.path('glass','Bulb glass',[{x:500,y:125,out:[345,125],in:[655,125]},{x:287,y:337,in:[287,214],out:[287,435]},{x:385,y:563,in:[340,490],out:[406,589]},{x:416,y:691,in:[416,638]},{x:584,y:691,out:[584,638]},{x:615,y:563,in:[594,589],out:[660,490]},{x:713,y:337,in:[713,435],out:[713,214]}],a.light,{gradient:{kind:'radial',centerX:36,centerY:35,radius:90,stops:[{offset:0,color:'#fffbe5'},{offset:.38,color:a.light},{offset:1,color:a.dark}]}});
 d.path('glass-reflection','Bulb glass / reflection',[{x:342,y:330,out:[349,213]},{x:457,y:170,in:[408,177],out:[470,164]},{x:458,y:192,in:[474,181],out:[398,220]},{x:365,y:333,in:[369,274],out:[357,346]}],'#ffffff',{appearance:{opacity:.64}});
 d.path('glass-shade','Bulb glass / rim',[{x:679,y:360,out:[665,455]},{x:594,y:590,in:[624,550],out:[584,630]},{x:584,y:666},{x:558,y:666,out:[566,599]},{x:648,y:443,in:[614,515],out:[665,391]}],a.dark,{appearance:{opacity:.22}});
 d.box('collar','Screw base / collar',395,657,210,43,15,'#d5e1df',{gradient:grad('#fff7da','#7c9295',0)});
 d.poly('support-left','Filament / support left',[[464,650],[434,385],[443,383],[476,650]],'#9d733d');
 d.poly('support-right','Filament / support right',[[535,650],[557,383],[566,385],[546,650]],'#9d733d');
 d.path('filament','Filament',[{x:436,y:379,out:[442,357]},{x:453,y:367,out:[462,388]},{x:473,y:383,out:[481,356]},{x:493,y:365,out:[500,387]},{x:513,y:382,out:[524,355]},{x:535,y:366,out:[546,386]},{x:566,y:378}], 'none',{stroke:'#ffed9b',width:10});
 // Filament is an open editable stroke rather than a fake closed filled contour.
 const filament=d.commands.at(-1);if(filament?.kind==='path')filament.path.closed=false;
 d.oval('glow-hotspot','Filament / glow',405,338,190,90,'#fff6c1',{appearance:{opacity:.17}});
 return [{name:'Bulb glass',minPaths:3,colors:[a.light]},{name:'Screw base',minPaths:5},{name:'Filament',minPaths:3}];
}
function satellite(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(270,761,460,42);
 d.box('beam','Solar panel / support beam',130,457,740,44,11,'#8c9da9',{gradient:grad('#dce6ed','#637887')});
 for(const [side,x] of [['left',112],['right',652]] as const){
   d.box(side+'-frame','Solar panel / '+side+' frame',x,360,236,230,16,'#b9c9d2',{gradient:grad('#e4edf1','#647a8d',120)});
   d.box(side+'-cells','Solar panel / '+side+' cells',x+12,372,212,206,9,a.base,{paintStack:[{kind:'gradient',gradient:grad(a.dark,a.light,120)},{kind:'pattern',pattern:{type:'grid',size:43,angle:0,weight:6,foreground:'#aac8df',background:'none'},opacity:.8}],fill:'none'});
   d.box(side+'-shine','Solar panel / '+side+' highlight',x+18,379,200,12,6,'#eff9ff',{appearance:{opacity:.22}});
 }
 d.box('body-side','Satellite body / side',377,382,270,250,36,'#566d7f',{gradient:grad('#b7c7d0','#44576a',0)});
 d.box('body','Satellite body',348,368,258,250,36,'#d4dfe5',{gradient:grad('#f8f7ee','#93a9b8',0)});
 d.box('body-panel','Satellite body / panel',369,395,213,185,28,'#8dabbc',{gradient:grad('#dae6eb','#708a9b')});
 d.box('gold-band','Satellite body / thermal band',368,545,216,35,10,'#d2a34f',{gradient:grad('#ffe6a0','#b07931',0)});
 d.box('receiver','Satellite body / receiver',391,416,166,97,14,'#365571',{gradient:grad('#749fb3','#243c56',120)});
 d.oval('receiver-light','Satellite body / indicator',415,440,28,28,'#78d7c1',{gradient:grad('#e2fff4','#369986')});
 d.box('mast','Antenna / mast',466,242,26,135,10,'#7391a2',{gradient:grad('#d5e3e4','#597d8e',0)});
 d.path('dish','Antenna / dish',[{x:351,y:219,out:[405,307]},{x:479,y:306,in:[416,306],out:[562,306]},{x:610,y:219,in:[560,307]}],'#a5b9c2',{gradient:grad('#f6f6e9','#89a7b8')});
 d.oval('dish-face','Antenna / dish face',351,186,259,65,'#d6e3e3',{gradient:grad('#fcf8e8','#96b9c5',0)});
 d.poly('dish-support','Antenna / feed support',[[479,215],[508,139],[518,144],[490,221]],'#8498a6');
 d.oval('feed','Antenna / feed',497,126,36,36,'#d7ab53',{gradient:grad('#fff1bd','#a97c32')});
 return [{name:'Satellite body',minPaths:5},{name:'Solar panel',minPaths:5,colors:[a.light]},{name:'Antenna',minPaths:4}];
}
function person(d:Drawing):VectorGenerationContract['parts']{
 if(d.brief.geometry.humanPose)return buildHumanPose(d,d.brief.geometry.humanPose);
 const a=d.brief.accent,skin='#c68863';
 d.shadow(300,855,400,42);
 d.poly('leg-left','Leg / left',[[438,585],[492,585],[486,835],[424,835]],'#3d4c63',{gradient:grad('#5a6d88','#2e3c50',0)});
 d.poly('leg-right','Leg / right',[[508,585],[562,585],[576,835],[514,835]],'#46566e',{gradient:grad('#66788f','#33435a',0)});
 d.box('shoe-left','Leg / left shoe',398,828,104,38,16,d.brief.modern?a.dark:'#2c3444',{gradient:grad('#55627a','#232b3a')});
 d.box('shoe-right','Leg / right shoe',508,828,104,38,16,d.brief.modern?a.dark:'#2c3444',{gradient:grad('#55627a','#232b3a')});
 d.poly('arm-left','Arm / left',[[392,378],[348,402],[296,596],[332,614],[386,452]],skin,{gradient:grad('#dfa87e','#b27652',0)});
 d.poly('arm-right','Arm / right',[[608,378],[652,402],[704,596],[668,614],[614,452]],skin,{gradient:grad('#b27652','#dfa87e',0)});
 d.poly('sleeve-left','Arm / left sleeve',[[400,348],[338,380],[320,456],[390,456]],a.dark,{gradient:grad(a.base,a.dark,0)});
 d.poly('sleeve-right','Arm / right sleeve',[[600,348],[662,380],[680,456],[610,456]],a.dark,{gradient:grad(a.dark,a.base,0)});
 d.box('neck','Head / neck',472,292,56,58,14,'#b27652',{gradient:grad('#cf9a70','#a06a48',0)});
 d.path('torso','Torso',[{x:385,y:360,out:[400,470]},{x:435,y:602},{x:565,y:602},{x:615,y:360,in:[600,470],out:[575,332]},{x:440,y:330,in:[425,332]}],a.base,{gradient:grad(a.light,a.base,0)});
 d.poly('collar','Torso / collar',[[462,330],[538,330],[500,384]],d.brief.modern?a.dark:'#f3ead8',{gradient:grad('#fff8e8','#d9c9a8')});
 d.oval('head','Head',408,108,184,204,skin,{gradient:grad('#eec09a','#bd7f57',125)});
 d.path('hair','Head / hair',[{x:406,y:222,out:[402,128]},{x:500,y:94,in:[448,96],out:[552,96]},{x:594,y:222,in:[598,128],out:[572,168]},{x:500,y:148,in:[548,158],out:[452,158]},{x:428,y:172,in:[420,196]}],'#3a2a22',{gradient:grad('#5d4433','#2c1f18',110)});
 d.oval('eye-left','Head / eye left',452,208,16,22,'#2c211b');
 d.oval('eye-right','Head / eye right',532,208,16,22,'#2c211b');
 d.oval('cheek-left','Head / cheek left',428,246,36,19,'#e59a7d',{appearance:{opacity:.5}});
 d.oval('cheek-right','Head / cheek right',536,246,36,19,'#e59a7d',{appearance:{opacity:.5}});
 d.stroke('smile','Head / smile',[{x:466,y:254,out:[478,274]},{x:500,y:280,in:[488,280],out:[512,280]},{x:534,y:254,in:[522,274]}],'#7a4632',7);
 return [{name:'Head',minPaths:6,minSpan:160},{name:'Torso',minPaths:2,colors:[a.base],minSpan:220},{name:'Arm',minPaths:4},{name:'Leg',minPaths:4}];
}
function tree(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(275,820,450,42);
 d.poly('branch-left','Trunk / branch left',[[492,560],[360,420],[378,402],[500,520]],'#6b4630',{gradient:grad('#8a5f40','#54351f',0)});
 d.poly('branch-right','Trunk / branch right',[[508,540],[648,408],[664,426],[514,568]],'#75502f',{gradient:grad('#96683f','#5d3c20',0)});
 d.path('trunk','Trunk',[{x:462,y:838,out:[470,690]},{x:480,y:515},{x:520,y:515},{x:538,y:838,in:[530,690],out:[516,854]},{x:484,y:854,in:[470,850]}],'#7c5233',{gradient:grad('#a06c42','#5a3820',0)});
 d.poly('trunk-shade','Trunk / shade',[[504,545],[520,515],[538,838],[512,842]],'#3f2716',{appearance:{opacity:.35}});
 const blob=(id:string,name:string,cx:number,cy:number,r:number,fill:string,style:Partial<Paint>={})=>{
  const pts:VectorNode[]=[];
  for(let i=0;i<8;i++){const t=i*Math.PI/4,rr=r*(i%2?0.86:1);pts.push({x:cx+rr*Math.cos(t),y:cy+rr*0.88*Math.sin(t)});}
  d.path(id,name,pts.map((pt,i)=>{const n=pts[(i+1)%8];return {...pt,out:[(pt.x+n.x)/2+(pt.x-cx)*.16,(pt.y+n.y)/2+(pt.y-cy)*.16]};}),fill,style);
 };
 blob('canopy-back-left','Canopy / back left',355,420,168,a.dark,{gradient:grad(a.base,a.dark,120)});
 blob('canopy-back-right','Canopy / back right',645,420,168,a.dark,{gradient:grad(a.base,a.dark,60)});
 blob('canopy-top','Canopy / top',500,268,168,a.base,{gradient:grad(a.light,a.base,115)});
 blob('canopy-left','Canopy / left',380,476,158,a.base,{gradient:grad(a.light,a.dark,125)});
 blob('canopy-right','Canopy / right',620,476,158,a.base,{gradient:grad(a.light,a.dark,55)});
 blob('canopy-front','Canopy / front',500,430,162,a.light,{gradient:grad(a.light,a.base,110)});
 d.oval('canopy-shade','Canopy / shade',330,468,340,132,a.dark,{appearance:{opacity:.22}});
 d.oval('canopy-highlight-1','Canopy / highlight 1',332,202,92,42,'#ffffff',{appearance:{opacity:.35}});
 d.oval('canopy-highlight-2','Canopy / highlight 2',565,318,72,34,'#ffffff',{appearance:{opacity:.3}});
 const fruit=d.brief.modern?'#e8b64c':'#d95f43';
 [[318,398],[608,452],[482,282]].forEach(([x,y],i)=>d.oval('fruit-'+i,'Fruit / '+(i+1),x,y,31,31,fruit,{gradient:grad('#f6c177','#b8432c',120)}));
 return [{name:'Canopy',minPaths:8,colors:[a.base],minSpan:520},{name:'Trunk',minPaths:4,minSpan:320},{name:'Fruit',minPaths:3}];
}
function mountain(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(170,835,660,40);
 d.path('ground','Ground',[{x:115,y:845},{x:115,y:762,out:[320,728]},{x:560,y:752,in:[430,770],out:[700,730]},{x:885,y:758,in:[800,742]},{x:885,y:845}],'#7d9471',{gradient:grad('#a8bd93','#5d7a58')});
 d.poly('peak-back','Mountain / back peak',[[468,724],[650,298],[832,724]],'#7e97ad',{gradient:grad('#b9cbdc','#5d7a94',0)});
 d.poly('peak-main','Mountain / main peak',[[168,742],[430,208],[692,742]],a.base,{gradient:grad(a.light,a.base,0)});
 d.poly('peak-facet','Mountain / main facet',[[430,208],[692,742],[472,742]],a.dark,{appearance:{opacity:.3}});
 d.poly('ridge-highlight','Mountain / ridge highlight',[[430,208],[454,332],[438,340],[418,242]],'#ffffff',{appearance:{opacity:.5}});
 d.poly('snowcap-main','Snowcap / main',[[430,208],[487,326],[453,300],[426,342],[398,298],[370,324]],'#f7fbff',{gradient:grad('#ffffff','#c9dcea')});
 d.poly('snowcap-back','Snowcap / back',[[650,298],[694,394],[663,372],[641,404],[618,370],[600,392]],'#eef6fc',{gradient:grad('#ffffff','#bfd4e6')});
 d.oval('foothill-left','Foothill / left',108,662,384,174,'#5f8560',{gradient:grad('#93b184','#46684c',110)});
 d.oval('foothill-right','Foothill / right',518,678,384,158,'#4f7757',{gradient:grad('#82a377','#3a5c43',70)});
 [[252,738],[722,748],[612,770]].forEach(([x,y],i)=>d.poly('pine-'+i,'Pine tree / '+(i+1),[[x,y-72],[x+23,y-26],[x+10,y-26],[x+27,y+14],[x+6,y+14],[x+6,y+36],[x-6,y+36],[x-6,y+14],[x-27,y+14],[x-10,y-26],[x-23,y-26]],'#33543e',{gradient:grad('#4d7a58','#274233')}));
 d.poly('trail','Trail',[[452,848],[498,722],[520,722],[544,848]],'#e8dcc0',{appearance:{opacity:.85}});
 d.poly('rock-1','Rock / 1',[[300,812],[338,778],[372,812],[350,830],[316,830]],'#8b98a3',{gradient:grad('#c3ced6','#6d7c88')});
 d.poly('rock-2','Rock / 2',[[648,818],[682,788],[714,818],[692,834],[664,834]],'#7e8d99',{gradient:grad('#b6c3cd','#5f7180')});
 return [{name:'Mountain',minPaths:4,colors:[a.base],minSpan:480},{name:'Snowcap',minPaths:2},{name:'Foothill',minPaths:2},{name:'Pine tree',minPaths:3}];
}
function wave(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(190,838,620,38);
 d.path('wave-body','Wave / body',[{x:170,y:842,out:[182,640]},{x:212,y:518,in:[196,408],out:[252,356]},{x:382,y:228,in:[286,286],out:[472,172]},{x:650,y:164,in:[556,148],out:[756,188]},{x:816,y:302,in:[802,248],out:[792,372]},{x:688,y:396,in:[742,402],out:[618,382]},{x:586,y:522,in:[558,452],out:[618,624]},{x:762,y:842,in:[702,732]}],a.base,{gradient:grad(a.light,a.base,105)});
 d.path('wave-shade','Wave / deep shade',[{x:586,y:522,out:[618,624]},{x:762,y:842},{x:618,y:842},{x:556,y:638,in:[566,570]}],a.dark,{appearance:{opacity:.28}});
 d.path('wave-inner','Wave / inner curl',[{x:298,y:842,out:[308,660]},{x:332,y:538,in:[330,430],out:[382,378]},{x:462,y:318,in:[414,338],out:[538,272]},{x:624,y:258,in:[572,252],out:[678,278]},{x:702,y:332,in:[700,306],out:[662,378]},{x:608,y:392,in:[632,392],out:[596,470]},{x:682,y:842,in:[646,640]}],a.light,{gradient:grad(a.light,a.base,100),appearance:{opacity:.55}});
 d.path('wave-stripe','Wave / stripe',[{x:238,y:652,out:[360,586]},{x:560,y:584,in:[470,574],out:[612,596]},{x:642,y:652,in:[620,630],out:[520,642]},{x:300,y:704,in:[420,700],out:[262,686]}],a.light,{appearance:{opacity:.45}});
 d.path('crest-highlight','Wave / crest highlight',[{x:252,y:502,out:[282,378]},{x:392,y:236,in:[338,282],out:[420,222]},{x:448,y:244,in:[428,252],out:[386,312]},{x:300,y:524,in:[332,424],out:[278,540]}],'#ffffff',{appearance:{opacity:.5}});
 d.path('foam-crest','Foam / crest',[{x:356,y:254,out:[420,196]},{x:540,y:152,in:[470,164],out:[642,142]},{x:762,y:206,in:[700,168],out:[812,244]},{x:828,y:304,in:[828,272],out:[788,320]},{x:724,y:252,in:[762,292],out:[688,224]},{x:560,y:206,in:[632,196],out:[486,210]},{x:414,y:282,in:[452,240],out:[382,292]},{x:366,y:308,in:[352,286]}],'#f4fbff',{gradient:grad('#ffffff','#cfe6f2')});
 [[756,358,46,31],[696,430,35,25],[802,442,29,21]].forEach(([x,y,w,h],i)=>d.oval('foam-bubble-'+i,'Foam / bubble '+(i+1),x,y,w,h,'#f4fbff',{appearance:{opacity:.92}}));
 [[842,232],[788,162],[688,102]].forEach(([x,y],i)=>d.oval('spray-'+i,'Spray / drop '+(i+1),x,y,20,30,a.light,{gradient:grad('#ffffff',a.base)}));
 d.path('front-swell','Wave / front swell',[{x:118,y:846},{x:118,y:762,out:[230,724]},{x:402,y:758,in:[320,786],out:[500,726]},{x:682,y:752,in:[590,782],out:[790,728]},{x:882,y:764,in:[842,748]},{x:882,y:846}],d.brief.modern?a.dark:'#2c5a7c',{gradient:grad(a.base,a.dark,95)});
 d.path('front-foam','Foam / front',[{x:118,y:770,out:[230,732]},{x:402,y:766,in:[320,794],out:[500,734]},{x:682,y:760,in:[590,790],out:[790,736]},{x:882,y:772,in:[842,756],out:[800,790]},{x:640,y:788,in:[740,800],out:[520,772]},{x:300,y:796,in:[420,806],out:[200,782]},{x:118,y:796,in:[150,788]}],'#eef8fd',{appearance:{opacity:.9}});
 return [{name:'Wave',minPaths:5,colors:[a.base],minSpan:560},{name:'Foam',minPaths:5},{name:'Spray',minPaths:3}];
}
function sun(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent,cx=500,cy=460;
 d.shadow(320,850,360,36);
 d.oval('glow','Sun disc / glow',232,192,536,536,a.light,{appearance:{opacity:.25}});
 for(let i=0;i<8;i++){
  const t=i*Math.PI/4-Math.PI/2,outer=d.brief.modern?282:(i%2?268:304),inner=202,w=.115;
  const p=(r:number,dt:number):[number,number]=>[cx+r*Math.cos(t+dt),cy+r*Math.sin(t+dt)];
  const [ax,ay]=p(inner,-w),[bx,by]=p(outer,0),[cx2,cy2]=p(inner,w),[mx,my]=p(inner-26,0);
  d.path('ray-'+i,'Sun ray / '+(i+1),[{x:ax,y:ay,out:p(outer-34,-w*.72)},{x:bx,y:by,in:p(outer-12,-w*.3),out:p(outer-12,w*.3)},{x:cx2,y:cy2,in:p(outer-34,w*.72),out:[mx,my]},{x:mx,y:my,in:[mx,my],out:[ax,ay]}],i%2?a.base:a.dark,{gradient:grad(a.light,a.base,Math.round((t*180/Math.PI+90+360)%360))});
 }
 d.oval('disc','Sun disc',298,258,404,404,a.base,{gradient:{kind:'radial',centerX:36,centerY:32,radius:88,stops:[{offset:0,color:'#fff7d6'},{offset:.45,color:a.light},{offset:1,color:a.base}]}});
 d.oval('disc-inner','Sun disc / inner',344,304,312,312,a.light,{gradient:grad(a.light,a.base,120),appearance:{opacity:.55}});
 d.oval('disc-ring','Sun disc / ring',320,280,360,360,'none',{stroke:a.dark,width:6,appearance:{opacity:.35}});
 d.oval('disc-highlight','Sun disc / highlight',382,328,112,58,'#ffffff',{appearance:{opacity:.65}});
 [[202,212,44],[802,298,34]].forEach(([x,y,r],i)=>d.poly('sparkle-'+i,'Sparkle / '+(i+1),[[x,y-r],[x+r*.24,y-r*.24],[x+r,y],[x+r*.24,y+r*.24],[x,y+r],[x-r*.24,y+r*.24],[x-r,y],[x-r*.24,y-r*.24]],a.dark,{gradient:grad(a.light,a.dark)}));
 return [{name:'Sun disc',minPaths:4,colors:[a.base],minSpan:380},{name:'Sun ray',minPaths:8},{name:'Sparkle',minPaths:2}];
}
function cloud(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(285,835,430,38);
 d.poly('bolt','Lightning bolt',[[518,542],[428,716],[492,716],[452,848],[592,664],[522,664],[578,542]],'#f0bd45');
 // One designed cloud (matched lobe rhythm) + one flat underside tone
 // following the same base curve — parts of one shape, not joined ovals.
 d.path('cloud-body','Cloud / body',designedCloudNodes(168,238,664,300),'#eef4f8');
 d.path('cloud-underside','Cloud / underside',designedCloudNodes(214,392,572,128),'#cfdde8');
 [[252,606],[348,662],[640,618],[726,678],[298,738],[682,758],[430,700],[560,742]].forEach(([x,y],i)=>d.path('raindrop-'+i,'Raindrop / '+(i+1),[{x:x+13,y,out:[x+26,y+24]},{x:x+26,y:y+34,in:[x+26,y+48],out:[x+18,y+56]},{x,y:y+34,in:[x+8,y+56],out:[x,y+48]}],a.base,{gradient:grad(a.light,a.base)}));
 // Contour arcs echo the lobe curves — detail matched to the cloud shape.
 [[300,392,470,330],[520,360,690,392]].forEach(([x1,y1,x2,y2],i)=>
  d.stroke('cloud-arc-'+i,'Cloud / contour arc '+(i+1),[{x:x1,y:y1,out:[(x1+x2)/2,y1-44]},{x:x2,y:y2}],'#b9cdd9',9));
 d.stroke('cloud-base-line','Cloud / base line',[{x:250,y:512,out:[500,540]},{x:760,y:506}],'#b9cdd9',9);
 return [{name:'Cloud',minPaths:5,minSpan:560},{name:'Raindrop',minPaths:8,colors:[a.base]},{name:'Lightning bolt'}];
}
function city(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent,glass=d.brief.modern?'#bfe3ee':'#ffe3a1';
 d.shadow(150,838,700,38);
 d.box('building-back-left','Building / back left',150,330,150,500,10,'#7d93a8',{gradient:grad('#a9bfd0','#5d768c')});
 d.box('building-back-center','Building / back centre',330,238,172,592,10,'#6d87a0',{gradient:grad('#9db4c8','#4f6a84')});
 d.box('building-back-right','Building / back right',638,298,162,532,10,'#8299ae',{gradient:grad('#b2c4d4','#637d94')});
 const front=(id:string,name:string,x:number,y:number,w:number,h:number)=>d.box(id,name,x,y,w,h,12,a.base,{fill:'none',paintStack:[{kind:'gradient',gradient:grad(a.base,a.dark,100)},{kind:'pattern',opacity:.5,pattern:{type:'grid',size:46,angle:0,weight:10,foreground:'#eaf4f8',background:'none'}}]});
 front('building-front-left','Building / front left',222,428,192,402);
 front('building-front-center','Building / front centre',452,356,202,474);
 front('building-front-right','Building / front right',678,458,182,372);
 [[262,478],[338,562],[498,416],[574,518],[718,518],[788,608]].forEach(([x,y],i)=>d.box('window-'+i,'Window / lit '+(i+1),x,y,34,44,6,glass,{gradient:grad('#fff6d8','#e8a94e')}));
 d.poly('antenna','Antenna / mast',[[548,356],[559,356],[553,252]],'#3c4c5e');
 d.oval('beacon','Antenna / beacon',542,232,22,22,'#d95f43',{gradient:grad('#ffb08a','#b83a26')});
 d.box('entrance','Building / entrance',522,740,62,90,8,'#2e3c4c',{gradient:grad('#54687c','#22303f')});
 d.box('street','Street',108,822,784,34,14,'#46566a',{gradient:grad('#68798e','#334254')});
 return [{name:'Building',minPaths:7,colors:[a.dark],minSpan:560},{name:'Window',minPaths:6},{name:'Antenna',minPaths:2}];
}
function house(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent,glass={gradient:grad('#cfeaf2','#5d8aa8',120)};
 d.shadow(210,838,580,38);
 d.box('chimney','Chimney',652,318,46,154,6,'#a85f4a',{gradient:grad('#cf8668','#7e4230',0)});
 d.box('chimney-cap','Chimney / cap',644,300,62,24,6,'#6e4a3a',{gradient:grad('#96705a','#54382c')});
 d.box('wall','Wall / front',285,468,430,362,14,'#f2e3c8',{gradient:grad('#fdf3dc','#dec39c',100)});
 d.poly('wall-side','Wall / side',[[715,468],[802,528],[802,830],[715,830]],'#d9bd94',{gradient:grad('#ecd6ae','#bfa078',0)});
 if(d.brief.modern){
  d.poly('roof','Roof',[[222,492],[778,492],[742,414],[258,414]],a.base,{gradient:grad(a.light,a.base)});
  d.box('roof-ridge','Roof / ridge',252,394,496,24,10,a.dark,{gradient:grad(a.base,a.dark)});
 }else{
  d.poly('roof','Roof',[[226,514],[452,362],[774,514],[688,514],[452,428],[312,514]],a.base,{gradient:grad(a.light,a.base,0)});
  d.oval('roof-ridge','Roof / ridge',464,344,72,26,a.dark,{gradient:grad(a.base,a.dark)});
 }
 d.poly('roof-shade','Roof / shade',d.brief.modern?[[742,414],[778,492],[640,492],[640,414]]:[[452,362],[774,514],[688,514],[452,428]],a.dark,{appearance:{opacity:.25}});
 d.box('window-left','Window / left',330,566,84,96,10,'#9fc6d8',glass);
 d.box('window-right','Window / right',586,566,84,96,10,'#9fc6d8',glass);
 d.box('window-left-bar','Window / left bar',368,566,7,96,3,'#f7efdc');
 d.box('window-right-bar','Window / right bar',624,566,7,96,3,'#f7efdc');
 d.box('window-left-hbar','Window / left cross bar',330,610,84,7,3,'#f7efdc');
 d.box('window-right-hbar','Window / right cross bar',586,610,84,7,3,'#f7efdc');
 d.box('eave','Roof / eave shadow',232,498,536,14,6,a.dark,{appearance:{opacity:.35}});
 d.box('door','Door',452,618,96,212,14,a.dark,{gradient:grad(a.base,a.dark,100)});
 d.box('door-window','Door / window',472,642,56,64,10,'#b9dcea',glass);
 d.oval('door-knob','Door / knob',524,720,17,17,'#e8bd62',{gradient:grad('#ffe9a8','#b98a34')});
 d.poly('walkway','Path / walkway',[[462,830],[538,830],[576,894],[424,894]],'#c9b48c',{gradient:grad('#e2d4b8','#b3a07e')});
 d.oval('bush-left','Bush / left',212,742,154,96,'#5f8a5e',{gradient:grad('#93b984','#46684a',115)});
 d.oval('bush-right','Bush / right',648,742,164,96,'#54805a',{gradient:grad('#86ad7c','#3e6244',65)});
 return [{name:'Roof',minPaths:3,colors:[a.base],minSpan:520},{name:'Wall',minPaths:2},{name:'Door',minPaths:3},{name:'Window',minPaths:4},{name:'Chimney',minPaths:2}];
}
function bridge(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(150,852,700,34);
 d.path('water','Water',[{x:105,y:856},{x:105,y:738,out:[260,706]},{x:460,y:736,in:[360,762],out:[580,706]},{x:895,y:738,in:[760,762]},{x:895,y:856}],'#4d84a8',{gradient:grad('#83b4cc','#33617f')});
 d.box('water-highlight','Water / highlight',228,782,210,15,7,'#ffffff',{appearance:{opacity:.45}});
 // Slender suspension construction: narrow pillars, delicate cables,
 // many thin hangers and a narrow deck — a bridge, not two towers.
 d.poly('pier-left','Pier / left leg A',[[296,556],[306,556],[304,960],[297,960]],'#71808f',{gradient:grad('#9fb0bd','#556575',0)});
 d.poly('pier-left-b','Pier / left leg B',[[322,556],[332,556],[331,960],[324,960]],'#71808f',{gradient:grad('#9fb0bd','#556575',0)});
 d.box('pier-left-bar','Pier / left crossbar',296,700,36,10,3,'#5d7186');
 d.poly('pier-right','Pier / right leg A',[[668,556],[678,556],[676,960],[669,960]],'#71808f',{gradient:grad('#9fb0bd','#556575',0)});
 d.poly('pier-right-b','Pier / right leg B',[[694,556],[704,556],[703,960],[696,960]],'#71808f',{gradient:grad('#9fb0bd','#556575',0)});
 d.box('pier-right-bar','Pier / right crossbar',668,700,36,10,3,'#5d7186');
 d.box('tower-left','Tower / left',308,208,12,380,3,a.base,{gradient:grad(a.light,a.base,0)});
 d.box('tower-right','Tower / right',680,208,12,380,3,a.base,{gradient:grad(a.base,a.dark,0)});
 d.box('tower-left-cap','Tower / left cap',303,196,22,12,4,a.dark,{gradient:grad(a.base,a.dark)});
 d.box('tower-right-cap','Tower / right cap',675,196,22,12,4,a.dark,{gradient:grad(a.base,a.dark)});
 d.stroke('cable-left','Cable / main left',[{x:112,y:546,out:[200,420]},{x:314,y:212,in:[252,310]}],a.dark,2.6);
 d.stroke('cable-center','Cable / main centre',[{x:314,y:212,out:[400,450]},{x:500,y:536,in:[452,522],out:[548,522]},{x:686,y:212,in:[600,450]}],a.dark,2.6);
 d.stroke('cable-right','Cable / main right',[{x:686,y:212,out:[748,310]},{x:888,y:546,in:[800,420]}],a.dark,2.6);
 // Hangers follow the main cable curve down to the deck, evenly spaced.
 for(let i=0;i<15;i++){const x=128+i*51.4;const cableY=x<314?546-(x-112)*1.65:x>686?212+(x-686)*1.65:536-Math.pow(Math.abs(x-500)/186,2)*324;
  d.box('suspender-'+i,'Cable / suspender '+(i+1),x-1,Math.max(258,cableY),2,552-Math.max(258,cableY),1,a.dark,{appearance:{opacity:.85}});}
 d.box('railing','Bridge deck / railing',72,540,856,5,2,d.brief.modern?a.light:'#e8dcc0',{gradient:grad('#ffffff','#c9b48c')});
 d.box('deck','Bridge deck',72,546,856,34,4,'#22344d',{gradient:grad('#5d7186','#2c3a4a')});
 return [{name:'Bridge deck',minPaths:2,minSpan:700},{name:'Tower',minPaths:4,colors:[a.base]},{name:'Cable',minPaths:8},{name:'Water',minPaths:2},{name:'Pier',minPaths:2}];
}
function factory(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent,glass={gradient:grad(d.brief.modern?'#d8f0f6':'#cfe0ea','#5d84a0',120)};
 d.shadow(165,838,670,38);
 [[664,148,88,58],[714,102,106,70],[784,62,90,58]].forEach(([x,y,w,h],i)=>d.oval('smoke-'+i,'Smoke / puff '+(i+1),x,y,w,h,'#b9c4cc',{gradient:grad('#e8eef2','#93a5b1'),appearance:{opacity:.88}}));
 d.poly('chimney','Chimney',[[660,642],[676,236],[738,236],[752,642]],'#a85f4a',{gradient:grad('#cf8668','#7e4230',0)});
 d.box('chimney-band','Chimney / band',671,298,72,36,6,a.base,{gradient:grad(a.light,a.base,0)});
 d.box('side-wing','Factory building / side wing',608,538,232,294,14,'#93a5b1',{gradient:grad('#c2d0d8','#728694',100)});
 d.box('main-hall','Factory building / main hall',165,498,472,334,16,a.base,{gradient:grad(a.light,a.base,100)});
 d.poly('sawtooth-roof','Factory building / sawtooth roof',[[165,502],[248,416],[332,502],[416,416],[500,502],[584,416],[637,502]],a.dark,{gradient:grad(a.base,a.dark)});
 [[205,556],[332,556],[205,688],[332,688]].forEach(([x,y],i)=>d.box('window-'+i,'Window / '+(i+1),x,y,80,84,10,'#a9c8da',glass));
 d.box('door','Factory building / door',526,666,78,166,10,'#334254',{gradient:grad('#54687c','#263242')});
 d.poly('pipe','Pipe / connector',[[632,596],[744,596],[744,624],[632,624]],'#7d8f9c',{gradient:grad('#b6c6d0','#5f7282')});
 d.box('tank','Storage tank',734,596,74,236,34,'#b9c8d2',{gradient:grad('#eef4f6','#8aa2b0',0)});
 d.box('tank-band','Storage tank / band',734,668,74,17,8,a.dark,{gradient:grad(a.base,a.dark,0)});
 return [{name:'Factory building',minPaths:4,colors:[a.base],minSpan:440},{name:'Chimney',minPaths:2},{name:'Smoke',minPaths:3},{name:'Window',minPaths:4}];
}
function car(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent,top=d.brief.modern?460:446,glass={gradient:grad('#d4eef6','#5d8aa8',120)};
 d.shadow(155,800,690,42);
 d.path('cabin','Car body / cabin',[{x:298,y:570,out:[330,500]},{x:382,y:top,in:[352,top+8],out:[470,top-4]},{x:618,y:top,in:[540,top-4],out:[664,top+24]},{x:708,y:570,in:[684,516]}],a.dark,{gradient:grad(a.base,a.dark,100)});
 d.poly('window-rear','Window / rear',[[402,top+24],[498,top+24],[498,552],[344,552]],'#a9cfe0',glass);
 d.poly('window-front','Window / front windscreen',[[522,top+24],[608,top+24],[670,552],[522,552]],'#b9dcea',glass);
 d.path('body','Car body',[{x:150,y:692,out:[152,622]},{x:300,y:564,in:[210,578],out:[470,556]},{x:702,y:564,in:[580,556],out:[796,580]},{x:858,y:692,in:[848,628],out:[852,724]},{x:168,y:736,in:[820,736],out:[152,724]}],a.base,{gradient:grad(a.light,a.base,95)});
 d.box('roof-highlight','Car body / roof highlight',398,top-8,216,16,8,a.light,{appearance:{opacity:.8}});
 d.poly('door','Car body / door',[[428,586],[586,586],[586,716],[428,716]],a.dark,{appearance:{opacity:.18}});
 d.box('door-handle','Car body / door handle',534,610,46,13,6,'#2e3c4c');
 d.box('stripe','Car body / side stripe',176,670,648,16,8,'#fdf3dc',{appearance:{opacity:.75}});
 d.oval('headlight','Headlight',798,616,50,32,'#ffe9a8',{gradient:grad('#fffbe0','#e8a94e')});
 d.box('taillight','Taillight',150,618,27,36,8,'#b83a3a',{gradient:grad('#e87a6a','#8c2626')});
 d.box('grille','Grille',826,660,31,42,10,'#46566a',{gradient:grad('#71839a','#334254',0)});
 d.box('bumper','Bumper',148,716,704,27,13,'#54687c',{gradient:grad('#8aa0b4','#3d4f63')});
 d.oval('arch-rear','Car body / rear wheel arch',218,648,164,164,'#22303f',{appearance:{opacity:.9}});
 d.oval('arch-front','Car body / front wheel arch',623,648,164,164,'#22303f',{appearance:{opacity:.9}});
 d.oval('wheel-rear','Wheel / rear',233,663,134,134,'#26313f',{gradient:{kind:'radial',centerX:50,centerY:50,radius:52,stops:[{offset:0,color:'#e8f0f4'},{offset:.3,color:'#a9bcc9'},{offset:.42,color:'#2c3a4a'},{offset:.82,color:'#26313f'},{offset:1,color:'#141c26'}]},stroke:'#46566a',width:6});
 d.oval('wheel-front','Wheel / front',638,663,134,134,'#26313f',{gradient:{kind:'radial',centerX:50,centerY:50,radius:52,stops:[{offset:0,color:'#e8f0f4'},{offset:.3,color:'#a9bcc9'},{offset:.42,color:'#2c3a4a'},{offset:.82,color:'#26313f'},{offset:1,color:'#141c26'}]},stroke:'#46566a',width:6});
 d.oval('hubcap-rear','Wheel / rear hubcap',271,701,58,58,'#c8d6de',{gradient:grad('#f4f8fa','#8aa2b0',120)});
 d.oval('hubcap-front','Wheel / front hubcap',676,701,58,58,'#c8d6de',{gradient:grad('#f4f8fa','#8aa2b0',120)});
 return [{name:'Car body',minPaths:5,colors:[a.base],minSpan:640},{name:'Window',minPaths:2},{name:'Wheel',minPaths:4},{name:'Headlight'}];
}
function train(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent,glass={gradient:grad('#d4eef6','#5d8aa8',120)};
 d.shadow(145,842,710,36);
 d.stroke('pantograph','Pantograph',[{x:450,y:210},{x:550,y:210},{x:500,y:220},{x:428,y:306},{x:500,y:220},{x:572,y:306}],'#3c4c5e',9);
 d.box('body','Train body',155,330,690,332,44,a.base,{gradient:grad(a.light,a.base,100)});
 d.poly('cab','Train body / cab',[[706,330],[802,330],[845,374],[845,618],[802,662],[706,662]],a.dark,{appearance:{opacity:.22}});
 d.box('roof','Train body / roof',186,300,618,50,23,d.brief.modern?a.dark:'#54687c',{gradient:grad('#8aa0b4','#3d4f63')});
 d.box('window-side-1','Window / side 1',218,392,152,98,15,'#a9cfe0',glass);
 d.box('window-side-2','Window / side 2',420,392,152,98,15,'#a9cfe0',glass);
 d.box('window-windscreen','Window / windscreen',724,382,94,112,17,'#b9dcea',glass);
 d.box('door','Train body / door',606,392,60,240,13,a.dark,{appearance:{opacity:.45}});
 d.box('stripe','Train body / stripe',155,544,690,35,13,'#fdf3dc',{appearance:{opacity:.92}});
 d.oval('headlight','Headlight',790,584,44,44,'#ffe9a8',{gradient:grad('#fffbe0','#e8a94e')});
 [232,452,672].forEach((x,i)=>d.oval('wheel-'+i,'Wheel / '+(i+1),x,663,106,106,'#26313f',{gradient:{kind:'radial',centerX:50,centerY:50,radius:52,stops:[{offset:0,color:'#d8e4ea'},{offset:.34,color:'#93a9ba'},{offset:.44,color:'#2c3a4a'},{offset:.82,color:'#26313f'},{offset:1,color:'#141c26'}]},stroke:'#46566a',width:5}));
 [178,458,718].forEach((x,i)=>d.box('sleeper-'+i,'Track / sleeper '+(i+1),x,790,56,36,6,'#7a5a3e',{gradient:grad('#a07a52','#5d4128')}));
 d.box('rail-upper','Track / rail upper',108,776,784,15,7,'#71839a',{gradient:grad('#c2d0da','#54687c')});
 d.box('rail-lower','Track / rail lower',108,812,784,15,7,'#5d7186',{gradient:grad('#a9bcc9','#46566a')});
 return [{name:'Train body',minPaths:5,colors:[a.base],minSpan:640},{name:'Window',minPaths:3},{name:'Wheel',minPaths:3},{name:'Track',minPaths:5}];
}
function boat(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(210,838,580,36);
 d.path('sail-main','Sail / main',[{x:512,y:202,out:[590,380]},{x:738,y:612,in:[650,520]},{x:512,y:612}],'#fbf6ea',{gradient:grad('#ffffff','#dccdb2',100)});
 d.path('sail-jib','Sail / jib',[{x:478,y:248,out:[420,420]},{x:298,y:612,in:[380,530]},{x:478,y:612}],d.brief.modern?a.light:'#e8ddc4',{gradient:grad('#ffffff',a.light,80)});
 d.path('sail-shade','Sail / main shade',[{x:512,y:202,out:[548,400]},{x:604,y:612,in:[566,500]},{x:512,y:612}],a.base,{appearance:{opacity:.16}});
 d.stroke('rigging','Mast / rigging',[{x:498,y:188},{x:302,y:612}],'#5d6b78',5);
 d.stroke('backstay','Mast / backstay',[{x:498,y:188},{x:758,y:612}],'#5d6b78',5);
 d.box('mast','Mast',490,172,17,472,7,'#7a5233',{gradient:grad('#a06c42','#5a3820',0)});
 d.box('boom','Mast / boom',490,596,264,16,7,'#8a5f3a',{gradient:grad('#b07c4c','#684226')});
 d.poly('flag','Flag',[[507,176],[578,197],[507,224]],a.base,{gradient:grad(a.light,a.dark,0)});
 d.box('cabin','Cabin',428,610,152,60,15,'#f2e3c8',{gradient:grad('#fdf3dc','#dec39c')});
 d.path('hull','Hull',[{x:212,y:666,out:[300,700]},{x:788,y:666,in:[700,700],out:[762,740]},{x:716,y:792,in:[640,806],out:[470,812]},{x:326,y:792,in:[420,812],out:[262,744]}],a.base,{gradient:grad(a.light,a.base,95)});
 d.poly('hull-stripe','Hull / stripe',[[238,698],[764,698],[746,732],[260,732]],'#fdf3dc',{appearance:{opacity:.9}});
 [398,488,578].forEach((x,i)=>d.oval('porthole-'+i,'Hull / porthole '+(i+1),x,736,31,31,'#2c4a5e',{gradient:grad('#9fd0e0','#23404f',120)}));
 d.path('water-back','Water / back swell',[{x:150,y:856},{x:150,y:806,out:[280,778]},{x:470,y:804,in:[380,828],out:[580,778]},{x:850,y:806,in:[730,830]},{x:850,y:856}],'#4d84a8',{gradient:grad('#83b4cc','#33617f')});
 d.path('water-foam','Water / foam',[{x:210,y:834,out:[330,812]},{x:520,y:832,in:[430,850],out:[630,812]},{x:800,y:834,in:[720,850],out:[700,856]},{x:430,y:856,in:[580,856],out:[300,856]},{x:230,y:852,in:[250,846]}],'#e6ecec',{appearance:{opacity:.5}});
 return [{name:'Sail',minPaths:3,minSpan:380},{name:'Mast',minPaths:4},{name:'Hull',minPaths:5,colors:[a.base],minSpan:520},{name:'Flag'},{name:'Water',minPaths:2}];
}
function airplane(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent,glass={gradient:grad('#a9d4e4','#33566e',120)};
 d.shadow(180,820,640,38);
 d.poly('wing-far','Wing / far',[[472,542],[348,692],[432,702],[548,578]],'#5d7186',{gradient:grad('#8aa0b4','#46566a',100)});
 d.box('engine-far','Engine / far',328,638,90,45,21,'#46566a',{gradient:grad('#71839a','#2e3c4c')});
 d.path('tail-fin','Tail fin',[{x:202,y:474,out:[222,392]},{x:252,y:298,in:[238,330],out:[292,292]},{x:334,y:300,in:[312,296],out:[348,392]},{x:362,y:474,in:[356,430]}],a.base,{gradient:grad(a.light,a.dark,100)});
 d.poly('stabilizer','Tail fin / stabilizer',[[214,542],[118,626],[186,642],[292,572]],a.dark,{gradient:grad(a.base,a.dark,100)});
 d.path('fuselage','Fuselage',[{x:184,y:480,out:[258,432]},{x:432,y:418,in:[338,418],out:[624,418]},{x:860,y:502,in:[792,436],out:[858,548]},{x:702,y:590,in:[802,582],out:[562,598]},{x:320,y:590,in:[432,598],out:[244,562]}],'#eef4f6',{gradient:grad('#ffffff',a.light,95)});
 d.path('nose-shade','Fuselage / nose shade',[{x:742,y:446,out:[806,462]},{x:860,y:502,in:[838,478],out:[856,542]},{x:796,y:576,in:[828,560],out:[762,540]},{x:736,y:492,in:[728,468]}],a.base,{appearance:{opacity:.22}});
 d.path('stripe','Fuselage / stripe',[{x:228,y:538,out:[430,556]},{x:838,y:528,in:[650,552],out:[830,548]},{x:760,y:578,in:[560,592],out:[400,584]},{x:252,y:572,in:[320,580],out:[236,556]}],d.brief.modern?a.dark:a.base,{gradient:grad(a.light,a.dark,0)});
 [378,438,498,558,618].forEach((x,i)=>d.oval('window-'+i,'Window / '+(i+1),x,476,27,21,'#33566e',glass));
 d.poly('cockpit','Window / cockpit',[[732,460],[802,486],[732,502]],'#33566e',glass);
 d.box('door','Fuselage / door',298,466,43,94,17,'none',{stroke:'#8aa0b0',width:5});
 d.poly('wing-main','Wing / main',[[502,556],[388,762],[502,770],[624,582]],a.base,{gradient:grad(a.light,a.dark,105)});
 d.box('engine-main','Engine / main',442,664,108,54,25,'#54687c',{gradient:grad('#93a9ba','#3d4f63')});
 return [{name:'Fuselage',minPaths:4,colors:[a.base],minSpan:620},{name:'Wing',minPaths:2},{name:'Window',minPaths:6},{name:'Tail fin',minPaths:2},{name:'Engine',minPaths:2}];
}
function book(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent,page={gradient:grad('#fffaf0','#e8dcc0',100)};
 d.shadow(230,830,540,38);
 d.path('cover','Book cover',[{x:500,y:332,out:[420,292]},{x:298,y:274,in:[356,282],out:[252,282]},{x:212,y:302,in:[232,288],out:[212,520]},{x:212,y:738,in:[212,620],out:[360,762]},{x:500,y:788,in:[430,776],out:[570,776]},{x:788,y:738,in:[640,762],out:[788,620]},{x:788,y:302,in:[788,520],out:[768,288]},{x:702,y:274,in:[748,282],out:[644,282]}],a.base,{gradient:grad(a.light,a.base,100)});
 d.poly('bookmark','Bookmark',[[638,730],[638,858],[667,830],[696,858],[696,724]],d.brief.modern?a.dark:'#c84b54',{gradient:grad('#e88a92','#9c323c')});
 d.path('page-left','Page / left',[{x:500,y:358,out:[430,322]},{x:320,y:306,in:[372,314],out:[282,314]},{x:248,y:330,in:[264,318],out:[248,520]},{x:248,y:706,in:[248,600],out:[380,730]},{x:500,y:754,in:[440,742]}],'#fbf3df',page);
 d.path('page-right','Page / right',[{x:500,y:358,out:[570,322]},{x:680,y:306,in:[628,314],out:[718,314]},{x:752,y:330,in:[736,318],out:[752,520]},{x:752,y:706,in:[752,600],out:[620,730]},{x:500,y:754,in:[560,742]}],'#f7ecd4',page);
 d.poly('spine-shade','Page / spine shade',[[487,358],[513,358],[513,754],[487,754]],'#c9b48c',{appearance:{opacity:.55}});
 [[286,402],[286,458],[286,514],[564,562],[564,618]].forEach(([x,y],i)=>d.box('text-line-'+i,'Page / text line '+(i+1),x,y,152,15,7,'#8a94a0',{appearance:{opacity:.55}}));
 d.box('illustration-frame','Page / illustration frame',558,384,168,144,13,a.light,{gradient:grad(a.light,a.base,120)});
 d.oval('illustration-sun','Page / illustration sun',614,410,56,56,'#f0bd45',{gradient:grad('#ffe89a','#dd9426')});
 d.poly('illustration-hill','Page / illustration hill',[[574,528],[642,464],[712,528]],'#5f8a5e',{gradient:grad('#93b984','#46684a')});
 d.poly('page-edge-left','Page / left edge',[[248,706],[500,754],[500,770],[248,724]],'#dcc9a2');
 d.poly('page-edge-right','Page / right edge',[[752,706],[500,754],[500,770],[752,724]],'#d2ba90');
 return [{name:'Book cover',colors:[a.base],minSpan:540},{name:'Page',minPaths:10},{name:'Bookmark'}];
}
function smartphone(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent,inset=d.brief.modern?22:34;
 d.shadow(355,862,290,34);
 d.box('button-volume','Button / volume',686,328,15,94,7,'#54687c',{gradient:grad('#8aa0b4','#3d4f63',0)});
 d.box('button-power','Button / power',686,444,15,66,7,'#54687c',{gradient:grad('#8aa0b4','#3d4f63',0)});
 d.box('body','Phone body',315,130,370,722,d.brief.modern?62:50,'#2e3c4c',{gradient:grad('#54687c','#1f2a38',110)});
 d.box('screen','Screen',315+inset,130+inset,370-2*inset,722-2*inset,38,a.base,{gradient:grad(a.light,a.base,115)});
 d.oval('wallpaper','Screen / wallpaper glow',404,232,192,192,'#ffffff',{appearance:{opacity:.22}});
 d.poly('highlight','Screen / highlight',[[362,798],[558,184],[638,184],[472,798]],'#ffffff',{appearance:{opacity:.14}});
 d.box('notch','Phone body / notch',448,130+inset,104,27,13,'#22303f');
 d.oval('front-camera','Phone body / front camera',491,136+inset,17,17,'#6fb6c9',{gradient:grad('#d8f4fa','#33566e')});
 const icons=['#e88a6a','#7fb069','#5d8aa8','#c9a0c8','#e8bd62','#6fb6a8'];
 icons.forEach((c,i)=>d.box('app-icon-'+i,'Screen / app icon '+(i+1),380+(i%3)*89,332+Math.floor(i/3)*102,63,63,17,c,{gradient:grad('#ffffff',c,120)}));
 d.box('dock','Screen / dock',364,732,272,66,21,'#ffffff',{appearance:{opacity:.28}});
 d.box('home-indicator','Screen / home indicator',454,806,92,11,5,'#ffffff',{appearance:{opacity:.85}});
 return [{name:'Phone body',minPaths:3,minSpan:640},{name:'Screen',minPaths:9,colors:[a.base]},{name:'Button',minPaths:2}];
}
function laptop(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent,inset=d.brief.modern?16:26;
 d.shadow(215,845,570,36);
 d.box('bezel','Screen / bezel',235,172,530,394,d.brief.modern?18:28,'#2e3c4c',{gradient:grad('#54687c','#1f2a38',110)});
 d.box('display','Screen / display',235+inset,172+inset,530-2*inset,394-2*inset,14,a.base,{gradient:grad(a.light,a.base,115)});
 d.box('title-bar','Screen / title bar',235+inset,172+inset,530-2*inset,44,14,'#ffffff',{appearance:{opacity:.85}});
 d.box('sidebar','Screen / sidebar',235+inset,216+inset,120,350-2*inset,10,'#ffffff',{appearance:{opacity:.28}});
 [282,342,402].forEach((y,i)=>d.oval('sidebar-item-'+i,'Screen / sidebar item '+(i+1),235+inset+38,y,24,24,'#ffffff',{appearance:{opacity:.85}}));
 d.poly('highlight','Screen / highlight',[[330,540],[560,214],[640,214],[440,540]],'#ffffff',{appearance:{opacity:.13}});
 [[408,268],[408,302]].forEach(([x,y],i)=>d.box('content-line-'+i,'Screen / content line '+(i+1),x,y,292,16,8,'#ffffff',{appearance:{opacity:.75}}));
 [[424,426,80],[504,381,125],[584,326,180]].forEach(([x,y,h],i)=>d.box('chart-bar-'+i,'Screen / chart bar '+(i+1),x,y,54,h,9,'#ffffff',{gradient:grad('#ffffff','#d8e8ee'),appearance:{opacity:.95}}));
 d.oval('webcam','Screen / webcam',489,180,22,22,'#6fb6c9',{gradient:grad('#d8f4fa','#33566e')});
 d.box('hinge','Keyboard base / hinge',298,556,404,28,11,'#71839a',{gradient:grad('#a9bcc9','#54687c')});
 d.path('base','Keyboard base',[{x:218,y:588},{x:782,y:588},{x:848,y:702,in:[820,660]},{x:152,y:702,out:[180,660]}],'#b9c8d2',{fill:'none',paintStack:[{kind:'gradient',gradient:grad('#eef4f6','#93a9ba')},{kind:'pattern',opacity:.32,pattern:{type:'dots',size:27,angle:0,weight:17,foreground:'#54687c',background:'none'}}]});
 d.box('trackpad','Keyboard base / trackpad',434,624,132,54,13,'#ffffff',{appearance:{opacity:.55}});
 return [{name:'Screen',minPaths:12,colors:[a.base],minSpan:480},{name:'Keyboard base',minPaths:3,minSpan:620}];
}
function coin(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(300,845,400,38);
 d.oval('coin-left','Coin / behind left',202,298,302,302,a.dark,{gradient:grad(a.base,a.dark,120)});
 d.oval('coin-right','Coin / behind right',518,378,282,282,a.dark,{gradient:grad(a.light,a.dark,60)});
 d.oval('coin-main','Coin / main',284,212,432,432,a.base,{gradient:{kind:'radial',centerX:35,centerY:30,radius:90,stops:[{offset:0,color:'#fff3cf'},{offset:.42,color:a.light},{offset:1,color:a.base}]}});
 d.oval('coin-rim','Coin / rim',311,239,378,378,'none',{stroke:a.dark,width:10,appearance:{opacity:.55}});
 d.oval('coin-field','Coin / inner field',348,276,304,304,a.light,{gradient:grad(a.light,a.base,120),appearance:{opacity:.5}});
 for(let i=0;i<8;i++){
  const t=i*Math.PI/4;
  d.oval('rim-dot-'+i,'Coin / rim dot '+(i+1),500+174*Math.cos(t)-9,428+174*Math.sin(t)-9,18,18,a.dark,{appearance:{opacity:.7}});
 }
 const star:[number,number][]=[];
 for(let i=0;i<10;i++){
  const t=-Math.PI/2+i*Math.PI/5,r=i%2?40:98;
  star.push([500+r*Math.cos(t),428+r*Math.sin(t)]);
 }
 d.poly('star','Star emblem',star,d.brief.modern?a.light:a.dark,{gradient:grad(a.base,a.dark,110)});
 const innerStar:[number,number][]=[];
 for(let i=0;i<10;i++){const t=-Math.PI/2+i*Math.PI/5,r=i%2?20:48;innerStar.push([500+r*Math.cos(t),428+r*Math.sin(t)]);}
 d.poly('star-inner','Star emblem / inner',innerStar,a.light);
 d.path('highlight','Coin / highlight',[{x:358,y:332,out:[392,268]},{x:512,y:238,in:[452,242],out:[478,262]},{x:430,y:292,in:[470,278],out:[398,306]},{x:376,y:356,in:[368,346]}],'#ffffff',{appearance:{opacity:.55}});
 d.path('shade','Coin / shade',[{x:642,y:524,out:[622,596]},{x:500,y:640,in:[568,636],out:[536,612]},{x:596,y:520,in:[580,578],out:[614,556]}],a.dark,{appearance:{opacity:.2}});
 return [{name:'Coin',minPaths:10,colors:[a.base],minSpan:400},{name:'Star emblem'}];
}
function chart(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(230,845,540,36);
 d.box('panel','Chart panel',175,172,650,654,d.brief.modern?20:38,'#f7f2e4',{gradient:grad('#fffaf0','#e6dcc4',110)});
 [300,440,580].forEach((y,i)=>d.box('gridline-'+i,'Gridline / '+(i+1),255,y,502,8,4,'#7d8f9c',{appearance:{opacity:.2}}));
 [[285,565,170],[410,475,260],[535,375,360],[660,255,480]].forEach(([x,y,h],i)=>d.box('bar-'+i,'Bar / '+(i+1),x,y,82,h,d.brief.modern?20:12,a.base,{gradient:grad(a.light,a.base,95)}));
 d.box('axis-vertical','Axis / vertical',238,232,14,516,7,'#46566a',{gradient:grad('#71839a','#334254',0)});
 d.box('axis-horizontal','Axis / horizontal',238,733,562,14,7,'#46566a',{gradient:grad('#71839a','#334254')});
 d.stroke('trend','Trend line',[{x:326,y:540},{x:451,y:450},{x:576,y:350},{x:698,y:234}],a.dark,11);
 d.poly('trend-arrow','Trend line / arrow head',[[668,216],[730,194],[718,256]],a.dark,{gradient:grad(a.base,a.dark)});
 [[326,540],[451,450],[576,350],[698,234]].forEach(([x,y],i)=>d.oval('data-point-'+i,'Data point / '+(i+1),x-13,y-13,26,26,'#ffffff',{stroke:a.dark,width:5}));
 return [{name:'Bar',minPaths:4,colors:[a.base],minSpan:420},{name:'Axis',minPaths:2},{name:'Trend line',minPaths:2},{name:'Data point',minPaths:4},{name:'Gridline',minPaths:3}];
}
function heart(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 const shape=(cx:number,cy:number,k:number):VectorNode[]=>[
  {x:cx,y:cy-32*k,in:[cx+28*k,cy-78*k],out:[cx-28*k,cy-78*k]},
  {x:cx-54*k,y:cy-18*k,in:[cx-62*k,cy-58*k],out:[cx-50*k,cy+28*k]},
  {x:cx,y:cy+58*k,in:[cx-30*k,cy+34*k],out:[cx+30*k,cy+34*k]},
  {x:cx+54*k,y:cy-18*k,in:[cx+50*k,cy+28*k],out:[cx+62*k,cy-58*k]}];
 d.shadow(310,838,380,38);
 d.oval('glow','Heart / glow',272,202,456,456,a.light,{appearance:{opacity:.22}});
 d.path('heart-layer','Heart / shadow layer',shape(524,470,3.8),a.dark,{appearance:{opacity:.22}});
 d.path('heart-main','Heart',shape(500,448,3.8),a.base,{gradient:{kind:'radial',centerX:34,centerY:28,radius:90,stops:[{offset:0,color:a.light},{offset:.55,color:a.base},{offset:1,color:a.dark}]}});
 d.path('heart-inner','Heart / inner',shape(500,440,3.05),'#ffffff',{appearance:{opacity:.16}});
 d.path('heart-shade','Heart / shade',[{x:562,y:248,out:[632,292]},{x:664,y:382,in:[656,330],out:[632,468]},{x:556,y:566,in:[600,512],out:[596,442]},{x:604,y:352,in:[612,410],out:[596,292]}],a.dark,{appearance:{opacity:.2}});
 d.oval('heart-highlight','Heart / highlight',382,282,88,48,'#ffffff',{appearance:{opacity:.6}});
 d.stroke('pulse','Pulse line',[{x:328,y:455},{x:420,y:455},{x:455,y:382},{x:505,y:528},{x:540,y:438},{x:576,y:455},{x:676,y:455}],'#ffffff',13);
 d.path('small-heart-left','Small heart / left',shape(252,302,.85),a.light,{gradient:grad(a.light,a.base,110)});
 d.path('small-heart-right','Small heart / right',shape(768,276,.7),a.base,{gradient:grad(a.light,a.dark,110)});
 [[248,522,31],[772,472,25]].forEach(([x,y,r],i)=>d.poly('sparkle-'+i,'Sparkle / '+(i+1),[[x,y-r],[x+r*.24,y-r*.24],[x+r,y],[x+r*.24,y+r*.24],[x,y+r],[x-r*.24,y+r*.24],[x-r,y],[x-r*.24,y-r*.24]],'#e8bd62',{gradient:grad('#ffe9a8','#c99634')}));
 [[202,418],[806,362]].forEach(([x,y],i)=>d.oval('dot-'+i,'Heart / dot '+(i+1),x,y,22,22,a.light,{appearance:{opacity:.8}}));
 d.oval('badge','Medical badge',646,596,152,152,'#ffffff',{gradient:grad('#ffffff','#e2ecf2',120),stroke:d.brief.modern?a.dark:a.base,width:6});
 d.box('badge-cross-vertical','Medical badge / cross vertical',700,630,45,84,10,a.base,{gradient:grad(a.light,a.base)});
 d.box('badge-cross-horizontal','Medical badge / cross horizontal',681,650,84,45,10,a.base,{gradient:grad(a.light,a.base,0)});
 return [{name:'Heart',minPaths:6,colors:[a.base],minSpan:380},{name:'Pulse line'},{name:'Medical badge',minPaths:3},{name:'Small heart',minPaths:2}];
}
function globe(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(300,855,400,34);
 d.stroke('axis-rod','Globe / axis rod',[{x:388,y:716},{x:612,y:184}],'#54687c',12);
 d.oval('meridian','Meridian ring',250,180,500,500,'none',{stroke:a.dark,width:9,appearance:{opacity:.5}});
 d.oval('sphere','Globe',272,202,456,456,a.base,{gradient:{kind:'radial',centerX:34,centerY:28,radius:90,stops:[{offset:0,color:'#eaf7ff'},{offset:.38,color:a.light},{offset:.72,color:a.base},{offset:1,color:a.dark}]}});
 const land={gradient:grad('#93b984','#46684a',115)};
 d.poly('continent-1','Globe / continent 1',[[330,302],[392,272],[448,292],[456,342],[408,402],[340,390],[306,342]],'#6d9a68',land);
 d.poly('continent-2','Globe / continent 2',[[472,458],[532,430],[582,468],[574,528],[522,576],[462,542],[444,494]],'#5f8a5e',land);
 d.poly('continent-3','Globe / continent 3',[[590,302],[650,318],[668,368],[632,410],[580,398],[562,344]],'#7aa873',land);
 d.poly('continent-4','Globe / continent 4',[[418,592],[486,576],[508,622],[462,656],[412,632]],'#54805a',land);
 d.path('ice-cap','Globe / ice cap',[{x:404,y:232,out:[452,206]},{x:596,y:232,in:[548,206],out:[560,258]},{x:500,y:272,in:[548,262],out:[452,262]},{x:432,y:256,in:[420,244]}],'#ffffff',{appearance:{opacity:.92}});
 d.oval('latitude-upper','Globe / latitude upper',302,302,396,148,'none',{stroke:'#ffffff',width:5,appearance:{opacity:.45}});
 d.oval('latitude-lower','Globe / latitude lower',302,428,396,148,'none',{stroke:'#ffffff',width:5,appearance:{opacity:.4}});
 d.oval('longitude','Globe / longitude',414,202,172,456,'none',{stroke:'#ffffff',width:5,appearance:{opacity:.4}});
 d.oval('highlight','Globe / highlight',358,272,112,62,'#ffffff',{appearance:{opacity:.55}});
 d.oval('axis-knob','Globe / axis knob',600,160,35,35,'#e8bd62',{gradient:grad('#ffe9a8','#b98a34')});
 d.box('stand-stem','Stand / stem',481,656,38,122,13,'#54687c',{gradient:grad('#8aa0b4','#3d4f63',0)});
 d.box('stand-base','Stand / base',364,770,272,44,19,d.brief.modern?a.base:a.dark,{gradient:grad(a.base,a.dark)});
 d.box('stand-foot','Stand / foot',328,806,344,31,15,'#46566a',{gradient:grad('#71839a','#334254')});
 return [{name:'Globe',minPaths:9,colors:[a.base],minSpan:430},{name:'Stand',minPaths:3},{name:'Meridian ring'}];
}
function gear(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent,cx=500,cy=470;
 d.shadow(300,850,400,36);
 const small:[number,number][]=[];
 for(let i=0;i<32;i++){
  const t=i*Math.PI/16,r=[106,106,82,82][i%4];
  small.push([738+r*Math.cos(t),268+r*Math.sin(t)]);
 }
 d.poly('small-gear','Small gear',small,d.brief.modern?a.light:a.dark,{gradient:grad(a.base,a.dark,115),appearance:{opacity:.92}});
 d.oval('small-gear-hub','Small gear / hub',702,232,72,72,'#e8eef2',{gradient:grad('#ffffff','#a9bcc9',120)});
 for(let i=0;i<8;i++){
  const t=i*Math.PI/4,ux=Math.cos(t),uy=Math.sin(t),vx=-uy,vy=ux;
  const p=(r:number,w:number):[number,number]=>[cx+r*ux+w*vx,cy+r*uy+w*vy];
  d.poly('tooth-'+i,'Gear tooth / '+(i+1),[p(184,-45),p(252,-38),p(252,38),p(184,45)],a.base,{gradient:grad(a.light,a.dark,Math.round((t*180/Math.PI+90+360)%360))});
 }
 d.oval('ring','Gear ring',298,268,404,404,a.base,{gradient:grad(a.light,a.base,120)});
 d.oval('ring-inner','Gear ring / inner disc',358,328,284,284,a.light,{gradient:grad(a.light,a.base,120),appearance:{opacity:.6}});
 d.path('ring-highlight','Gear ring / highlight',[{x:368,y:382,out:[398,318]},{x:512,y:286,in:[452,292],out:[486,312]},{x:420,y:356,in:[462,338],out:[398,368]},{x:384,y:410,in:[376,398]}],'#ffffff',{appearance:{opacity:.5}});
 d.path('ring-shade','Gear ring / shade',[{x:632,y:556,out:[612,626]},{x:500,y:668,in:[568,664],out:[536,640]},{x:596,y:552,in:[580,608],out:[614,590]}],a.dark,{appearance:{opacity:.2}});
 d.oval('hub','Hub',424,394,152,152,'#54687c',{gradient:grad('#93a9ba','#334254',120)});
 d.oval('hub-hole','Hub / centre hole',464,434,72,72,'#f7f2e4',{gradient:grad('#ffffff','#dccdb2',120)});
 return [{name:'Gear tooth',minPaths:8},{name:'Gear ring',minPaths:3,colors:[a.base],minSpan:380},{name:'Hub',minPaths:2},{name:'Small gear',minPaths:2}];
}
function farm(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(165,842,670,38);
 d.path('field-back','Field / back',[{x:110,y:850},{x:110,y:640,out:[320,596]},{x:560,y:622,in:[440,648],out:[700,592]},{x:890,y:640,in:[800,612]},{x:890,y:850}],a.base,{gradient:grad(a.light,a.base,100)});
 d.path('field-front','Field / front',[{x:110,y:850},{x:110,y:744,out:[330,712]},{x:560,y:738,in:[450,764],out:[700,710]},{x:890,y:746,in:[800,724]},{x:890,y:850}],a.dark,{gradient:grad(a.base,a.dark,95),appearance:{opacity:.55}});
 [[250,850,392,648],[500,850,500,640],[750,850,608,648]].forEach(([x1,y1,x2,y2],i)=>
  d.poly('crop-row-'+i,'Field / crop row '+(i+1),[[x1-26,y1],[x2-9,y2],[x2+9,y2],[x1+26,y1]],'#e8d98a',{gradient:grad('#f6ecc0','#cdb45e'),appearance:{opacity:.8}}));
 d.box('silo','Silo',662,330,96,316,42,'#b9c8d2',{gradient:grad('#eef4f6','#8aa2b0',0)});
 d.path('silo-cap','Silo / cap',[{x:656,y:356,out:[676,292]},{x:710,y:272,in:[692,280],out:[728,280]},{x:764,y:356,in:[744,292]}],'#8a5f4a',{gradient:grad('#b07c5c','#6e4630')});
 d.box('barn','Barn',300,452,330,218,14,'#b3503f',{gradient:grad('#d97a5e','#8c3a2c',100)});
 d.poly('barn-roof','Barn / roof',[[268,470],[388,356],[542,356],[662,470],[592,470],[542,402],[388,402],[338,470]],'#6e4630',{gradient:grad('#96684a','#54351f')});
 d.box('barn-door','Barn / door',418,540,94,130,10,'#7e4230',{gradient:grad('#a05a40','#5d2f20')});
 d.poly('barn-door-cross','Barn / door cross',[[418,540],[512,670],[496,670],[418,556],[418,654],[496,540],[512,540],[434,670],[418,670]],'#f2e3c8',{appearance:{opacity:.9}});
 d.oval('barn-window','Barn / window',442,452,46,46,'#ffe9a8',{gradient:grad('#fffbe0','#e8a94e'),stroke:'#6e4630',width:6});
 d.box('fence-rail','Fence / rail',128,700,744,15,7,'#8a5f3a',{gradient:grad('#b07c4c','#684226')});
 [168,462,756].forEach((x,i)=>d.box('fence-post-'+i,'Fence / post '+(i+1),x,668,24,92,7,'#7a5233',{gradient:grad('#a06c42','#5a3820',0)}));
 d.oval('hay-bale','Hay bale',716,716,128,96,'#e3c26a',{gradient:grad('#f6e2a0','#c49a3e',115)});
 d.oval('hay-bale-ring','Hay bale / ring',748,734,64,60,'none',{stroke:'#b98a34',width:7,appearance:{opacity:.7}});
 return [{name:'Field',minPaths:5,colors:[a.base],minSpan:640},{name:'Barn',minPaths:5,minSpan:300},{name:'Silo',minPaths:2},{name:'Fence',minPaths:4}];
}
function brain(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(300,838,400,38);
 d.path('brain-main','Brain',[{x:500,y:214,out:[430,178],in:[570,178]},{x:352,y:268,in:[386,222],out:[292,300]},{x:288,y:420,in:[282,352],out:[282,486]},{x:372,y:574,in:[318,544],out:[430,606]},{x:500,y:592,in:[462,592],out:[538,592]},{x:628,y:574,in:[570,606],out:[682,544]},{x:712,y:420,in:[718,486],out:[718,352]},{x:648,y:268,in:[708,300],out:[614,222]}],a.base,{gradient:{kind:'radial',centerX:36,centerY:28,radius:90,stops:[{offset:0,color:a.light},{offset:.55,color:a.base},{offset:1,color:a.dark}]}});
 d.path('brain-right','Brain / right hemisphere',[{x:500,y:214,out:[570,178]},{x:648,y:268,in:[614,222],out:[708,300]},{x:712,y:420,in:[718,352],out:[718,486]},{x:628,y:574,in:[682,544],out:[570,606]},{x:500,y:592}],a.dark,{appearance:{opacity:.22}});
 d.stroke('brain-centre','Brain / centre fold',[{x:500,y:226},{x:488,y:360},{x:512,y:470},{x:500,y:584}],a.dark,8);
 const folds:[number,number,number,number][]=[[360,330,448,300],[348,446,442,470],[392,540,466,512],[640,330,552,300],[652,446,558,470],[608,540,534,512]];
 folds.forEach(([x1,y1,x2,y2],i)=>d.stroke('fold-'+i,'Brain fold / '+(i+1),[{x:x1,y:y1,out:[(x1+x2)/2,y1-34]},{x:x2,y:y2,in:[(x1+x2)/2,y2+30]}],a.dark,9));
 d.box('stem','Brain stem',466,584,68,104,26,a.dark,{gradient:grad(a.base,a.dark,0)});
 d.oval('highlight','Brain / highlight',362,262,120,56,'#ffffff',{appearance:{opacity:.5}});
 [[222,268,34],[792,330,27]].forEach(([x,y,r],i)=>d.poly('sparkle-'+i,'Sparkle / '+(i+1),[[x,y-r],[x+r*.24,y-r*.24],[x+r,y],[x+r*.24,y+r*.24],[x,y+r],[x-r*.24,y+r*.24],[x-r,y],[x-r*.24,y-r*.24]],'#e8bd62',{gradient:grad('#ffe9a8','#c99634')}));
 [[238,470],[764,512]].forEach(([x,y],i)=>d.oval('dot-'+i,'Brain / dot '+(i+1),x,y,24,24,a.light,{appearance:{opacity:.85}}));
 return [{name:'Brain',minPaths:4,colors:[a.base],minSpan:380},{name:'Brain fold',minPaths:6},{name:'Brain stem'}];
}
function shield(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 const outline=(k:number):VectorNode[]=>[
  {x:500,y:168+k,in:[500,168+k],out:[500,168+k]},
  {x:742-k,y:252+k*.4,in:[640-k*.4,208+k*.6],out:[742-k,420]},
  {x:500,y:826-k,in:[742-k,640],out:[258+k,640]},
  {x:258+k,y:252+k*.4,in:[258+k,420],out:[360+k*.4,208+k*.6]}];
 d.shadow(310,848,380,36);
 d.path('shield-outer','Shield',outline(0),a.dark,{gradient:grad(a.base,a.dark,110)});
 d.path('shield-inner','Shield / inner field',outline(38),a.base,{gradient:{kind:'radial',centerX:38,centerY:26,radius:92,stops:[{offset:0,color:a.light},{offset:.55,color:a.base},{offset:1,color:a.dark}]}});
 d.path('shield-band','Shield / top band',[{x:330,y:292,out:[420,262]},{x:670,y:292,in:[580,262],out:[664,348]},{x:500,y:404,in:[606,384],out:[394,384]},{x:336,y:348,in:[332,320]}],'#f2e3c8',{gradient:grad('#fdf3dc','#dec39c'),appearance:{opacity:.95}});
 const star:[number,number][]=[];
 for(let i=0;i<10;i++){const t=-Math.PI/2+i*Math.PI/5,r=i%2?46:112;star.push([500+r*Math.cos(t),560+r*Math.sin(t)]);}
 d.poly('star','Star emblem',star,'#f0bd45',{gradient:grad('#ffe89a','#dd9426',110)});
 d.path('shield-shade','Shield / shade',[{x:610,y:262,out:[692,330]},{x:690,y:520,in:[700,430],out:[640,660]},{x:540,y:780,in:[600,720],out:[610,620]},{x:628,y:420,in:[636,520],out:[620,330]}],a.dark,{appearance:{opacity:.22}});
 d.oval('shield-highlight','Shield / highlight',356,300,96,52,'#ffffff',{appearance:{opacity:.45}});
 [[500,214],[330,300],[670,300],[500,772]].forEach(([x,y],i)=>d.oval('rivet-'+i,'Shield / rivet '+(i+1),x-13,y-13,26,26,'#e8bd62',{gradient:grad('#ffe9a8','#b98a34',120)}));
 [[252,640],[276,716],[748,640],[724,716]].forEach(([x,y],i)=>d.path('laurel-'+i,'Laurel / leaf '+(i+1),[{x,y,out:[x+(i<2?-38:38),y-16]},{x:x+(i<2?-52:52),y:y-58,in:[x+(i<2?-30:30),y-52],out:[x+(i<2?-14:14),y-30]},{x,y:y-6,in:[x+(i<2?-6:6),y-22]}],'#5f8a5e',{gradient:grad('#93b984','#46684a')}));
 return [{name:'Shield',minPaths:6,colors:[a.base],minSpan:420},{name:'Star emblem'},{name:'Laurel',minPaths:4}];
}
function speech(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(255,842,490,38);
 d.path('bubble-tail','Speech bubble / tail',[{x:330,y:640},{x:262,y:800,out:[300,760]},{x:452,y:668,in:[396,700]}],a.dark,{gradient:grad(a.base,a.dark,100)});
 d.box('bubble','Speech bubble',172,196,656,478,96,a.base,{gradient:{kind:'radial',centerX:34,centerY:26,radius:95,stops:[{offset:0,color:a.light},{offset:.55,color:a.base},{offset:1,color:a.dark}]}});
 d.box('bubble-inner','Speech bubble / inner',206,230,588,410,76,'#ffffff',{gradient:grad('#ffffff','#e8f0f2',110),appearance:{opacity:.92}});
 d.oval('bubble-highlight','Speech bubble / highlight',252,262,150,58,'#ffffff',{appearance:{opacity:.75}});
 [342,464,586].forEach((x,i)=>d.oval('dot-'+i,'Message dot / '+(i+1),x,382,72,72,i===1?a.dark:a.base,{gradient:grad(a.light,a.dark,120)}));
 d.box('bubble-line','Speech bubble / line',322,528,356,26,13,a.light,{appearance:{opacity:.8}});
 d.path('small-tail','Small bubble / tail',[{x:716,y:742},{x:778,y:842,out:[748,806]},{x:640,y:764,in:[688,786]}],a.light,{gradient:grad(a.light,a.base,100)});
 d.box('small-bubble','Small bubble',596,646,252,150,62,a.light,{gradient:grad(a.light,a.base,110)});
 [650,712,774].forEach((x,i)=>d.oval('small-dot-'+i,'Small bubble / dot '+(i+1),x,700,34,34,'#ffffff',{appearance:{opacity:.95}}));
 [[196,150,30],[826,196,24]].forEach(([x,y,r],i)=>d.poly('sparkle-'+i,'Sparkle / '+(i+1),[[x,y-r],[x+r*.24,y-r*.24],[x+r,y],[x+r*.24,y+r*.24],[x,y+r],[x-r*.24,y+r*.24],[x-r,y],[x-r*.24,y-r*.24]],'#e8bd62',{gradient:grad('#ffe9a8','#c99634')}));
 return [{name:'Speech bubble',minPaths:4,colors:[a.base],minSpan:580},{name:'Message dot',minPaths:3},{name:'Small bubble',minPaths:4}];
}
function pin(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(235,850,530,36);
 d.box('map','Map',158,238,684,574,42,'#e9e2c8',{gradient:grad('#fdf6dc','#dccfa6',110)});
 d.poly('map-park','Map / park',[[196,300],[392,272],[452,420],[330,520],[196,470]],'#9dbb8a',{gradient:grad('#c2d8ae','#7ba068',110)});
 d.path('map-river','Map / river',[{x:158,y:660,out:[320,612]},{x:520,y:668,in:[430,700],out:[640,612]},{x:842,y:646,in:[760,700],out:[842,700]},{x:842,y:812},{x:158,y:812}],'#8fc3d8',{gradient:grad('#c2e2ee','#5d9ab8'),appearance:{opacity:.85}});
 d.poly('map-road-1','Map / road 1',[[158,560],[842,428],[842,466],[158,606]],'#ffffff',{appearance:{opacity:.9}});
 d.poly('map-road-2','Map / road 2',[[560,238],[640,812],[596,812],[500,238]],'#ffffff',{appearance:{opacity:.75}});
 d.oval('pulse-ring','Pulse ring',356,560,288,86,'none',{stroke:a.base,width:9,appearance:{opacity:.45}});
 d.oval('pulse-ring-inner','Pulse ring / inner',404,578,192,56,'none',{stroke:a.base,width:7,appearance:{opacity:.65}});
 d.path('pin-body','Map pin',[{x:500,y:628,out:[428,540],in:[572,540]},{x:352,y:372,in:[352,478],out:[352,286]},{x:500,y:196,in:[416,196],out:[584,196]},{x:648,y:372,in:[648,286],out:[648,478]}],a.base,{gradient:{kind:'radial',centerX:36,centerY:28,radius:90,stops:[{offset:0,color:a.light},{offset:.55,color:a.base},{offset:1,color:a.dark}]}});
 d.oval('pin-hole','Map pin / centre',428,300,144,144,'#ffffff',{gradient:grad('#ffffff','#e2ecf2',120)});
 d.oval('pin-dot','Map pin / dot',472,344,56,56,a.dark,{gradient:grad(a.base,a.dark,120)});
 d.oval('pin-highlight','Map pin / highlight',404,252,82,44,'#ffffff',{appearance:{opacity:.6}});
 [[262,356],[724,330]].forEach(([x,y],i)=>d.oval('marker-'+i,'Map / marker '+(i+1),x,y,30,30,'#e8bd62',{gradient:grad('#ffe9a8','#b98a34',120),stroke:'#ffffff',width:5}));
 return [{name:'Map pin',minPaths:4,colors:[a.base],minSpan:280},{name:'Map',minPaths:5,minSpan:600},{name:'Pulse ring',minPaths:2}];
}
function magnifier(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(255,845,490,38);
 d.poly('handle','Handle',[[592,600],[668,524],[848,728],[764,812]],'#7a5233',{gradient:grad('#a06c42','#54351f',100)});
 d.poly('handle-grip','Handle / grip',[[700,618],[764,682],[724,724],[658,658]],a.dark,{gradient:grad(a.base,a.dark,100)});
 d.oval('rim','Lens rim',168,148,536,536,a.base,{gradient:grad(a.light,a.dark,120)});
 d.oval('rim-inner','Lens rim / inner',204,184,464,464,a.dark,{gradient:grad(a.base,a.dark,120)});
 d.oval('glass','Lens glass',228,208,416,416,'#cfeaf2',{gradient:{kind:'radial',centerX:34,centerY:28,radius:90,stops:[{offset:0,color:'#ffffff'},{offset:.45,color:'#d8f0f6'},{offset:1,color:'#8fc3d8'}]}});
 [[318,452,110],[418,392,170],[518,322,240]].forEach(([x,y,h],i)=>d.box('found-bar-'+i,'Found chart / bar '+(i+1),x,y,62,h,12,a.base,{gradient:grad(a.light,a.base,95),appearance:{opacity:.9}}));
 d.box('found-axis','Found chart / axis',296,560,300,13,6,'#46566a',{appearance:{opacity:.8}});
 d.path('reflection','Lens glass / reflection',[{x:292,y:470,out:[306,338]},{x:420,y:248,in:[362,268],out:[438,238]},{x:444,y:276,in:[452,258],out:[386,318]},{x:326,y:478,in:[340,404],out:[312,492]}],'#ffffff',{appearance:{opacity:.6}});
 d.oval('highlight','Lens glass / highlight',332,282,84,44,'#ffffff',{appearance:{opacity:.75}});
 [[206,132,28],[742,238,22]].forEach(([x,y,r],i)=>d.poly('sparkle-'+i,'Sparkle / '+(i+1),[[x,y-r],[x+r*.24,y-r*.24],[x+r,y],[x+r*.24,y+r*.24],[x,y+r],[x-r*.24,y+r*.24],[x-r,y],[x-r*.24,y-r*.24]],'#e8bd62',{gradient:grad('#ffe9a8','#c99634')}));
 return [{name:'Lens rim',minPaths:2,colors:[a.base],minSpan:480},{name:'Lens glass',minPaths:3},{name:'Handle',minPaths:2},{name:'Found chart',minPaths:4}];
}
function key(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(235,830,530,38);
 d.oval('bow','Key bow',150,300,280,280,'none',{stroke:a.base,width:56});
 d.oval('bow-shade','Key bow / shade',150,300,280,280,'none',{stroke:a.dark,width:56,appearance:{opacity:.18}});
 d.oval('bow-highlight','Key bow / highlight',190,332,104,46,'#ffffff',{appearance:{opacity:.55}});
 d.box('shaft','Key shaft',410,404,434,72,34,a.base,{gradient:grad(a.light,a.base,95)});
 d.box('shaft-groove','Key shaft / groove',470,432,330,15,7,a.dark,{appearance:{opacity:.4}});
 d.box('collar-1','Key collar / 1',440,382,42,116,16,a.dark,{gradient:grad(a.base,a.dark,0)});
 d.box('collar-2','Key collar / 2',506,392,30,96,13,a.dark,{gradient:grad(a.base,a.dark,0),appearance:{opacity:.85}});
 d.poly('tooth-1','Key tooth / 1',[[716,476],[782,476],[782,596],[716,596]],a.base,{gradient:grad(a.light,a.base,100)});
 d.poly('tooth-2','Key tooth / 2',[[796,476],[844,476],[844,556],[796,556]],a.dark,{gradient:grad(a.base,a.dark,100)});
 d.box('shine','Key shaft / shine',480,414,320,16,8,'#ffffff',{appearance:{opacity:.55}});
 [[252,196,30],[806,300,24]].forEach(([x,y,r],i)=>d.poly('sparkle-'+i,'Sparkle / '+(i+1),[[x,y-r],[x+r*.24,y-r*.24],[x+r,y],[x+r*.24,y+r*.24],[x,y+r],[x-r*.24,y+r*.24],[x-r,y],[x-r*.24,y-r*.24]],'#e8bd62',{gradient:grad('#ffe9a8','#c99634')}));
 d.oval('dot','Key / dot',742,646,26,26,a.light,{appearance:{opacity:.85}});
 return [{name:'Key bow',minPaths:3,colors:[a.base],minSpan:320},{name:'Key shaft',minPaths:3},{name:'Key tooth',minPaths:2},{name:'Key collar',minPaths:2}];
}
function trophy(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(300,852,400,36);
 d.path('handle-left','Handle / left',[{x:330,y:308,out:[238,322]},{x:252,y:486,in:[228,420],out:[282,528]},{x:386,y:540,in:[330,532]}],'none',{stroke:a.base,width:42});
 d.path('handle-right','Handle / right',[{x:670,y:308,out:[762,322]},{x:748,y:486,in:[772,420],out:[718,528]},{x:614,y:540,in:[670,532]}],'none',{stroke:a.base,width:42});
 d.path('cup','Trophy cup',[{x:318,y:238},{x:682,y:238,out:[682,420]},{x:612,y:576,in:[668,520],out:[566,612]},{x:500,y:626,in:[538,620],out:[462,620]},{x:388,y:576,in:[434,612],out:[332,520]},{x:318,y:238,in:[318,420]}],a.base,{gradient:{kind:'radial',centerX:36,centerY:24,radius:95,stops:[{offset:0,color:'#fff3cf'},{offset:.42,color:a.light},{offset:1,color:a.base}]}});
 d.box('cup-rim','Trophy cup / rim',300,206,400,52,24,a.dark,{gradient:grad(a.base,a.dark,95)});
 d.path('cup-shade','Trophy cup / shade',[{x:592,y:262,out:[596,420]},{x:540,y:592,in:[576,528],out:[512,612]},{x:500,y:620,out:[540,560]},{x:556,y:420,in:[548,520],out:[562,330]}],a.dark,{appearance:{opacity:.2}});
 const star:[number,number][]=[];
 for(let i=0;i<10;i++){const t=-Math.PI/2+i*Math.PI/5,r=i%2?34:84;star.push([500+r*Math.cos(t),412+r*Math.sin(t)]);}
 d.poly('star','Star emblem',star,'#ffffff',{gradient:grad('#ffffff','#f0d9a0',110),appearance:{opacity:.95}});
 d.oval('cup-highlight','Trophy cup / highlight',368,292,92,50,'#ffffff',{appearance:{opacity:.55}});
 d.poly('stem','Trophy stem',[[462,620],[538,620],[560,716],[440,716]],a.dark,{gradient:grad(a.base,a.dark,0)});
 d.box('base','Trophy base',372,710,256,58,16,a.base,{gradient:grad(a.light,a.base,95)});
 d.box('base-plate','Trophy base / plate',332,764,336,46,15,'#46566a',{gradient:grad('#71839a','#334254')});
 [[300,690],[700,690]].forEach(([x,y],i)=>d.path('laurel-'+i,'Laurel / '+(i+1),[{x,y,out:[x+(i?-52:52),y-70]},{x:x+(i?18:-18),y:y-150,in:[x+(i?44:-44),y-128],out:[x+(i?6:-6),y-84]},{x:x+(i?34:-34),y:y-26,in:[x+(i?22:-22),y-58]}],'#5f8a5e',{gradient:grad('#93b984','#46684a')}));
 [[232,214,30],[772,250,24]].forEach(([x,y,r],i)=>d.poly('sparkle-'+i,'Sparkle / '+(i+1),[[x,y-r],[x+r*.24,y-r*.24],[x+r,y],[x+r*.24,y+r*.24],[x,y+r],[x-r*.24,y+r*.24],[x-r,y],[x-r*.24,y-r*.24]],'#e8bd62',{gradient:grad('#ffe9a8','#c99634')}));
 return [{name:'Trophy cup',minPaths:4,colors:[a.base],minSpan:340},{name:'Handle',minPaths:2},{name:'Star emblem'},{name:'Trophy base',minPaths:2}];
}
function river(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(165,848,670,36);
 d.path('hill-left','Hill / left',[{x:105,y:700,out:[130,470]},{x:300,y:330,in:[210,380],out:[400,300]},{x:520,y:470,in:[470,380],out:[560,560]},{x:560,y:700}],'#6d9a68',{gradient:grad('#a8c496','#4f7757',110)});
 d.path('hill-right','Hill / right',[{x:470,y:700,out:[500,500]},{x:650,y:360,in:[570,410],out:[760,330]},{x:895,y:520,in:[850,420],out:[895,600]},{x:895,y:700}],'#5f8a5e',{gradient:grad('#93b984','#46684a',70)});
 d.oval('cloud-1','Cloud / 1',212,196,216,96,'#ffffff',{gradient:grad('#ffffff','#c9dcea'),appearance:{opacity:.95}});
 d.oval('cloud-2','Cloud / 2',596,156,256,108,'#ffffff',{gradient:grad('#ffffff','#c9dcea'),appearance:{opacity:.9}});
 d.path('bank-back','River bank / back',[{x:105,y:856},{x:105,y:668,out:[340,620]},{x:660,y:656,in:[500,690],out:[800,622]},{x:895,y:664,in:[860,640]},{x:895,y:856}],'#7d9471',{gradient:grad('#a8bd93','#5d7a58')});
 d.path('river-body','River',[{x:408,y:856,out:[430,760]},{x:368,y:700,in:[396,724],out:[330,664]},{x:420,y:606,in:[370,624],out:[486,574]},{x:580,y:856,in:[540,730]}],a.base,{gradient:grad(a.light,a.base,100)});
 d.path('river-highlight','River / highlight',[{x:452,y:856,out:[466,768]},{x:424,y:708,in:[448,732],out:[402,676]},{x:462,y:624,in:[430,644],out:[500,606]},{x:528,y:856,in:[506,742]}],'#ffffff',{appearance:{opacity:.4}});
 [[452,742],[500,800]].forEach(([x,y],i)=>d.oval('foam-'+i,'Foam / '+(i+1),x,y,74,24,'#eef8fd',{appearance:{opacity:.9}}));
 [196,252,742].forEach((x,i)=>d.stroke('reed-'+i,'Reed / '+(i+1),[{x,y:800},{x:x+(i===1?-14:16),y:690}],'#46684a',9));
 [[300,812],[668,826]].forEach(([x,y],i)=>d.poly('stone-'+i,'Stone / '+(i+1),[[x,y],[x+34,y-30],[x+72,y],[x+50,y+18],[x+18,y+18]],'#8b98a3',{gradient:grad('#c3ced6','#6d7c88')}));
 d.oval('tree-canopy','Tree / canopy',690,452,150,128,'#5f8a5e',{gradient:grad('#93b984','#46684a',110)});
 d.poly('tree-trunk','Tree / trunk',[[754,566],[776,566],[782,668],[748,668]],'#7c5233',{gradient:grad('#a06c42','#5a3820',0)});
 return [{name:'River',minPaths:2,colors:[a.base],minSpan:240},{name:'Hill',minPaths:2,minSpan:520},{name:'River bank'},{name:'Reed',minPaths:3}];
}
/** Phase 4 detail layers: each family gains named, addressable detail paths
 * under its existing part names (so PulseCut part layers keep owning them),
 * lifting every family into the high-20s/low-30s of paths before grading. */
function detailLayers(d:Drawing){
 // Designed-family subjects carry their own matched detail; the generic
 // scatter layer would only add machine-joined clutter on top of them.
 if(d.brief.geometry.humanPose||['bird','deer','butterfly','tree','mountain','sun','house','river'].includes(d.brief.subject))return;
 const a=d.brief.accent;
 const dot=(id:string,name:string,x:number,y:number,r:number,fill:string,op=.85)=>
  d.oval('detail-'+id,name,x-r,y-r,r*2,r*2,fill,{gradient:grad(mix(fill,'#ffffff',.4),fill,120),appearance:{opacity:op}});
 const spark=(id:string,name:string,x:number,y:number,r:number,fill='#e8bd62')=>
  d.poly('detail-'+id,name,[[x,y-r],[x+r*.24,y-r*.24],[x+r,y],[x+r*.24,y+r*.24],[x,y+r],[x-r*.24,y+r*.24],[x-r,y],[x-r*.24,y-r*.24]],fill,{gradient:grad(mix(fill,'#ffffff',.45),fill)});
 const line=(id:string,name:string,pts:[number,number][],color:string,w=6)=>
  d.stroke('detail-'+id,name,pts.map(([x,y])=>({x,y})),color,w);
 switch(d.brief.subject){
 case 'camera':
  [[196,356],[792,356],[196,664],[792,664]].forEach(([x,y],i)=>dot('screw-'+i,'Camera body / screw '+(i+1),x,y,10,'#d6e4dc'));
  for(let i=0;i<8;i++){const t=i*Math.PI/4;d.box('detail-focus-tick-'+i,'Optical lens / focus tick '+(i+1),470+188*Math.cos(t)-3,544+188*Math.sin(t)-3,7,7,3,'#e8f0e4',{appearance:{opacity:.8}});}
  dot('red-dot','Camera body / red dot',742,470,13,'#c84b54');
  d.box('detail-hot-shoe','Camera body / hot shoe',452,206,96,22,6,'#46566a',{gradient:grad('#8aa0b4','#334254')});
  line('strap-left','Camera body / strap left',[[150,360],[104,470],[132,610]],a.dark,12);
  line('strap-right','Camera body / strap right',[[850,360],[896,470],[868,610]],a.dark,12);
  break;
 case 'rocket':
  [[430,470],[570,470],[430,570],[570,570]].forEach(([x,y],i)=>dot('rivet-'+i,'Rocket body / rivet '+(i+1),x,y,8,'#8aa2b0'));
  d.poly('detail-fin-stripe-l','Fin / left stripe',[[330,640],[392,668],[380,696],[312,668]],'#ffffff',{appearance:{opacity:.5}});
  d.poly('detail-fin-stripe-r','Fin / right stripe',[[670,640],[608,668],[620,696],[688,668]],'#ffffff',{appearance:{opacity:.5}});
  [[392,806],[608,806],[500,884]].forEach(([x,y],i)=>spark('flame-spark-'+i,'Exhaust flame / spark '+(i+1),x,y,20,'#f0a04e'));
  [[330,780,64,34],[606,780,64,34],[436,842,128,44]].forEach(([x,y,w,h],i)=>
   d.oval('detail-smoke-'+i,'Exhaust flame / smoke '+(i+1),x,y,w,h,'#c8d4dc',{appearance:{opacity:.55}}));
  spark('star-1','Rocket body / star 1',238,268,24);spark('star-2','Rocket body / star 2',768,352,18);
  break;
 case 'plant':
  [[392,318],[612,300],[452,470],[566,486]].forEach(([x,y],i)=>
   d.oval('detail-leaflet-'+i,'Foliage / leaflet '+(i+1),x-44,y-24,88,48,a.light,{gradient:grad(a.light,a.base,115),appearance:{opacity:.85}}));
  d.box('detail-pot-band','Ceramic pot / band',330,706,340,26,12,'#8c4b35',{appearance:{opacity:.55}});
  d.oval('detail-saucer','Ceramic pot / saucer',292,792,416,44,'#a35a3e',{gradient:grad('#cf8668','#7e4230')});
  [[392,628],[500,618],[608,628]].forEach(([x,y],i)=>dot('pebble-'+i,'Soil / pebble '+(i+1),x,y,13,'#8a7a63'));
  [[330,760],[500,748],[670,760]].forEach(([x,y],i)=>dot('pot-dot-'+i,'Ceramic pot / dot '+(i+1),x,y,11,'#f2d8b8',.8));
  break;
 case 'clock':
  for(let i=0;i<12;i++){const t=i*Math.PI/6;dot('minute-dot-'+i,'Hour marker / minute dot '+(i+1),500+196*Math.sin(t),500-196*Math.cos(t),6,'#7d97ab',.8);}
  d.oval('detail-face-ring','Clock face / inner ring',262,262,476,476,'none',{stroke:a.base,width:5,appearance:{opacity:.35}});
  d.oval('detail-glass','Clock face / glass highlight',330,292,190,86,'#ffffff',{appearance:{opacity:.4}});
  dot('hub-cap','Hand pivot / cap',500,500,10,'#ffffff');
  spark('sparkle','Clock frame / sparkle',806,238,22);
  break;
 case 'bulb':
  for(let i=0;i<8;i++){const t=i*Math.PI/4-Math.PI/2;
   line('ray-'+i,'Bulb glass / ray '+(i+1),[[500+268*Math.cos(t),380+268*Math.sin(t)],[500+318*Math.cos(t),380+318*Math.sin(t)]],a.base,10);}
  d.oval('detail-glow-ring','Bulb glass / glow ring',196,76,608,608,'none',{stroke:a.light,width:7,appearance:{opacity:.4}});
  [[452,712],[452,748]].forEach(([x,y],i)=>d.box('detail-thread-shine-'+i,'Screw base / thread shine '+(i+1),x,y,96,8,4,'#ffffff',{appearance:{opacity:.55}}));
  spark('sparkle','Bulb glass / sparkle',806,238,24);
  break;
 case 'satellite':
  for(let i=0;i<6;i++){dot('cell-dot-l-'+i,'Solar panel / left cell dot '+(i+1),160+(i%3)*62,420+Math.floor(i/3)*92,8,'#eaf6ff',.8);
   dot('cell-dot-r-'+i,'Solar panel / right cell dot '+(i+1),700+(i%3)*62,420+Math.floor(i/3)*92,8,'#eaf6ff',.8);}
  [[386,398],[620,398],[386,600],[620,600]].forEach(([x,y],i)=>dot('rivet-'+i,'Satellite body / rivet '+(i+1),x,y,8,'#71839a'));
  line('signal-1','Antenna / signal arc 1',[[548,96],[596,66],[648,84]],a.base,8);
  line('signal-2','Antenna / signal arc 2',[[566,62],[628,22],[694,48]],a.light,8);
  spark('star','Satellite body / star',196,238,20);
  break;
 case 'person':
  d.oval('detail-ear-l','Head / ear left',398,216,26,40,'#c68863',{gradient:grad('#dfa87e','#b27652')});
  d.oval('detail-ear-r','Head / ear right',576,216,26,40,'#c68863',{gradient:grad('#dfa87e','#b27652')});
  line('brow-l','Head / brow left',[[448,192],[472,186]],'#3a2a22',7);
  line('brow-r','Head / brow right',[[528,186],[552,192]],'#3a2a22',7);
  line('nose','Head / nose',[[500,218],[494,240],[506,244]],'#a06a48',6);
  d.path('detail-hair-shine','Head / hair shine',[{x:448,y:132,out:[486,112]},{x:548,y:128,in:[516,114],out:[524,142]},{x:470,y:150,in:[506,140],out:[458,144]}],'#ffffff',{appearance:{opacity:.35}});
  [452,500,548].forEach((y,i)=>dot('button-'+i,'Torso / button '+(i+1),500,y,9,'#ffffff'));
  d.box('detail-belt','Torso / belt',432,580,136,24,9,'#3a2f28',{gradient:grad('#5d4a3a','#2c211b')});
  d.box('detail-pocket','Torso / pocket',448,486,52,44,8,a.dark,{appearance:{opacity:.5}});
  d.box('detail-sole-l','Leg / left sole',398,856,104,13,6,'#141c26');
  d.box('detail-sole-r','Leg / right sole',508,856,104,13,6,'#141c26');
  break;
 case 'tree':
  [[300,330],[430,240],[580,238],[706,338],[356,520],[648,520],[500,360],[500,540]].forEach(([x,y],i)=>
   d.oval('detail-leaf-cluster-'+i,'Canopy / leaf cluster '+(i+1),x-52,y-36,104,72,i%2?a.light:a.base,{gradient:grad(a.light,a.base,115),appearance:{opacity:.8}}));
  [[452,700],[486,640],[522,720]].forEach(([x,y],i)=>line('bark-'+i,'Trunk / bark line '+(i+1),[[x,y],[x+8,y+84]],'#3f2716',6));
  d.poly('detail-root-l','Trunk / root left',[[470,838],[398,866],[452,872],[492,848]],'#6b4630',{gradient:grad('#8a5f40','#54351f')});
  d.poly('detail-root-r','Trunk / root right',[[530,838],[602,866],[548,872],[508,848]],'#6b4630',{gradient:grad('#8a5f40','#54351f')});
  [300,420,580,700].forEach((x,i)=>line('grass-'+i,'Trunk / grass tuft '+(i+1),[[x,862],[x-12,818],[x+4,862],[x+18,824]],a.dark,7));
  break;
 case 'mountain':
  [[330,330],[520,430],[640,420]].forEach(([x,y],i)=>line('slope-'+i,'Mountain / slope line '+(i+1),[[x,y],[x+52,y+92]],'#ffffff',6));
  [[196,724],[806,720],[452,782]].forEach(([x,y],i)=>d.poly('detail-pine-'+i,'Pine tree / extra '+(i+1),[[x,y-64],[x+21,y-22],[x+9,y-22],[x+24,y+12],[x+5,y+12],[x+5,y+32],[x-5,y+32],[x-5,y+12],[x-24,y+12],[x-9,y-22],[x-21,y-22]],'#2c4a38',{gradient:grad('#4d7a58','#223c2c')}));
  d.oval('detail-cloud-1','Mountain / cloud 1',150,196,220,72,'#ffffff',{appearance:{opacity:.9}});
  d.oval('detail-cloud-2','Mountain / cloud 2',640,150,240,78,'#ffffff',{appearance:{opacity:.85}});
  line('bird-1','Mountain / bird 1',[[250,150],[272,132],[294,150]],'#33465e',6);
  line('bird-2','Mountain / bird 2',[[700,110],[718,96],[736,110]],'#33465e',5);
  spark('snow-sparkle','Snowcap / sparkle',430,252,18,'#ffffff');
  break;
 case 'wave':
  [[300,560],[430,470],[560,430],[660,560]].forEach(([x,y],i)=>dot('bubble-'+i,'Foam / bubble extra '+(i+1),x,y,13,'#ffffff',.75));
  [240,420,600].forEach((x,i)=>line('water-line-'+i,'Wave / water line '+(i+1),[[x,796],[x+120,796]],'#ffffff',7));
  [[820,300],[852,380],[760,240]].forEach(([x,y],i)=>dot('droplet-'+i,'Spray / droplet '+(i+1),x,y,11,a.light));
  d.path('detail-crest-curl','Foam / crest curl',[{x:620,y:210,out:[690,220]},{x:720,y:300,in:[706,262],out:[668,330]},{x:620,y:330,in:[664,330],out:[640,272]}],'#ffffff',{appearance:{opacity:.65}});
  break;
 case 'sun':
  d.oval('detail-corona-1','Sun disc / corona ring 1',252,212,496,496,'none',{stroke:a.light,width:8,appearance:{opacity:.45}});
  d.oval('detail-corona-2','Sun disc / corona ring 2',206,166,588,588,'none',{stroke:a.base,width:6,appearance:{opacity:.28}});
  for(let i=0;i<8;i++){const t=i*Math.PI/4-Math.PI/2+Math.PI/8;
   line('ray-line-'+i,'Sun ray / line '+(i+1),[[500+238*Math.cos(t),460+238*Math.sin(t)],[500+292*Math.cos(t),460+292*Math.sin(t)]],a.base,9);}
  spark('sparkle-3','Sparkle / 3',720,640,26);spark('sparkle-4','Sparkle / 4',268,660,20);
  break;
 case 'cloud':
  d.oval('detail-puff-1','Cloud / puff extra 1',300,300,190,120,'#f4f8fb',{gradient:grad('#ffffff','#c3d4e0',110)});
  d.oval('detail-puff-2','Cloud / puff extra 2',520,286,200,126,'#eef4f8',{gradient:grad('#ffffff','#b9c9d6',110)});
  [[196,700],[420,760],[584,724],[772,600]].forEach(([x,y],i)=>
   d.path('detail-raindrop-'+i,'Raindrop / extra '+(i+1),[{x:x+12,y,out:[x+24,y+22]},{x:x+24,y:y+32,in:[x+24,y+44],out:[x+16,y+52]},{x,y:y+32,in:[x+8,y+52],out:[x,y+44]}],a.base,{gradient:grad(a.light,a.base)}));
  line('wind-1','Cloud / wind line 1',[[150,560],[300,548]],'#9db8c8',8);
  line('wind-2','Cloud / wind line 2',[[700,540],[852,528]],'#9db8c8',8);
  break;
 case 'city':
  for(let i=0;i<12;i++)d.box('detail-window-'+i,'Window / grid '+(i+1),258+(i%4)*118,470+Math.floor(i/4)*104,32,42,6,i%3?'#fdf3dc':'#bfe3ee',{appearance:{opacity:.9}});
  d.box('detail-roof-box-1','Building / rooftop box 1',368,206,64,34,6,'#54687c',{gradient:grad('#8aa0b4','#3d4f63')});
  d.box('detail-roof-box-2','Building / rooftop box 2',692,266,58,32,6,'#54687c',{gradient:grad('#8aa0b4','#3d4f63')});
  [220,500,780].forEach((x,i)=>{line('lamp-post-'+i,'Street / lamp post '+(i+1),[[x,822],[x,748]],'#334254',7);dot('lamp-'+i,'Street / lamp '+(i+1),x,738,14,'#ffe9a8');});
  [300,500,700].forEach((x,i)=>d.box('detail-road-mark-'+i,'Street / road marking '+(i+1),x,834,72,10,5,'#ffffff',{appearance:{opacity:.7}}));
  break;
 case 'house':
  [330,420,510,600].forEach((x,i)=>line('roof-tile-'+i,'Roof / tile line '+(i+1),[[x,470],[500+(x-500)*.32,300]],a.dark,6));
  d.box('detail-curtain-l','Window / left curtain',300,558,34,106,10,'#f6e8ee',{appearance:{opacity:.85}});
  d.box('detail-curtain-r','Window / right curtain',666,558,34,106,10,'#f6e8ee',{appearance:{opacity:.85}});
  [[286,806],[352,822],[652,822],[718,806]].forEach(([x,y],i)=>dot('flower-'+i,'Bush / flower '+(i+1),x,y,13,i%2?'#e88aa8':'#f0c75e'));
  [[452,862],[500,880]].forEach(([x,y],i)=>d.oval('detail-stone-'+i,'Path / stepping stone '+(i+1),x-34,y-12,68,24,'#b8a888',{gradient:grad('#e2d4b8','#9c8c6c')}));
  [[690,180,64,40],[730,132,84,50]].forEach(([x,y,w,h],i)=>d.oval('detail-smoke-'+i,'Chimney / smoke '+(i+1),x,y,w,h,'#d8e2e8',{appearance:{opacity:.8}}));
  d.box('detail-step','Door / step',438,824,124,20,8,'#9c8c6c',{gradient:grad('#c9b48c','#7d6c4e')});
  break;
 case 'bridge':
  [348,408,468,532,592,652].forEach((x,i)=>{const y=252+Math.round(284*Math.pow((x-500)/210,2)*.62);
   d.box('detail-suspender-'+i,'Cable / suspender extra '+(i+1),x-3,Math.min(y,540),6,558-Math.min(y,540),3,a.dark,{appearance:{opacity:.65}});});
  [220,500,780].forEach((x,i)=>{line('lamp-post-'+i,'Bridge deck / lamp post '+(i+1),[[x,534],[x,470]],'#334254',7);dot('lamp-'+i,'Bridge deck / lamp '+(i+1),x,460,14,'#ffe9a8');});
  [260,500,720].forEach((x,i)=>line('ripple-'+i,'Water / ripple '+(i+1),[[x,800],[x+110,800]],'#ffffff',7));
  d.box('detail-tower-window-l','Tower / left window',302,330,24,54,8,'#fdf3dc',{appearance:{opacity:.9}});
  d.box('detail-tower-window-r','Tower / right window',674,330,24,54,8,'#fdf3dc',{appearance:{opacity:.9}});
  break;
 case 'factory':
  [[205,622],[332,622],[648,596],[648,688]].forEach(([x,y],i)=>d.box('detail-window-'+i,'Window / extra '+(i+1),x,y,72,58,9,'#b9dcea',{gradient:grad('#eaf6fc','#5d84a0',120)}));
  [250,360,470].forEach((x,i)=>d.box('detail-vent-'+i,'Factory building / roof vent '+(i+1),x,452,44,30,7,'#54687c',{gradient:grad('#8aa0b4','#3d4f63')}));
  d.box('detail-crate-1','Factory building / crate 1',196,760,72,72,8,'#b07c4c',{gradient:grad('#cf9c66','#7d552e')});
  d.box('detail-crate-2','Factory building / crate 2',282,782,58,50,8,'#9c6c3e',{gradient:grad('#bd8c56','#684226')});
  line('pipe-vertical','Pipe / vertical',[[700,596],[700,760]],'#7d8f9c',16);
  [[618,196,70,44],[676,150,86,52]].forEach(([x,y,w,h],i)=>d.oval('detail-smoke-'+i,'Smoke / extra puff '+(i+1),x,y,w,h,'#c8d4dc',{appearance:{opacity:.75}}));
  break;
 case 'car':
  line('door-line','Car body / door outline',[[428,586],[428,716],[586,716],[586,586]],a.dark,3.5);
  d.oval('detail-mirror','Car body / mirror',688,540,44,30,'#334254',{gradient:grad('#71839a','#263242')});
  [[300,730],[705,730]].forEach(([x,y],i)=>{for(let j=0;j<3;j++){const t=j*Math.PI/3;
   line('spoke-'+i+'-'+j,'Wheel / spoke '+(i*3+j+1),[[x-44*Math.cos(t),y-44*Math.sin(t)],[x+44*Math.cos(t),y+44*Math.sin(t)]],'#54687c',8);}});
  d.box('detail-exhaust','Car body / exhaust',128,742,44,20,9,'#71839a',{gradient:grad('#a9bcc9','#4c5e70')});
  [260,500,740].forEach((x,i)=>d.box('detail-road-'+i,'Car body / road marking '+(i+1),x,824,96,12,6,'#e8dcc0',{appearance:{opacity:.85}}));
  break;
 case 'train':
  [238,330,422].forEach((x,i)=>d.box('detail-window-'+i,'Window / extra '+(i+1),x,522,68,62,11,'#b9dcea',{gradient:grad('#eaf6fc','#5d8aa8',120)}));
  d.box('detail-door-window','Train body / door window',618,420,36,72,9,'#b9dcea',{gradient:grad('#eaf6fc','#5d8aa8',120)});
  dot('headlight','Train body / headlight',812,586,17,'#ffe9a8');
  dot('taillight','Train body / taillight',182,586,14,'#e87a6a');
  [250,420,590].forEach((x,i)=>d.box('detail-bogie-'+i,'Wheel / bogie '+(i+1),x,700,110,34,12,'#334254',{gradient:grad('#54687c','#22303f')}));
  for(let i=0;i<7;i++)d.box('detail-sleeper-'+i,'Track / sleeper '+(i+1),190+i*96,806,54,16,6,'#7a5233',{appearance:{opacity:.9}});
  break;
 case 'boat':
  line('sail-seam-1','Sail / seam 1',[[528,300],[600,520]],a.dark,3.5);
  line('sail-seam-2','Sail / seam 2',[[496,340],[420,540]],a.dark,3.5);
  d.poly('detail-flag','Sail / flag',[[500,150],[566,168],[500,192]],'#c84b54',{gradient:grad('#e87a6a','#a83a44')});
  [300,500,700].forEach((x,i)=>line('wave-line-'+i,'Hull / wave line '+(i+1),[[x,826],[x+110,826]],'#ffffff',7));
  line('bird-1','Sail / bird 1',[[240,220],[262,202],[284,220]],'#33465e',6);
  line('bird-2','Sail / bird 2',[[730,180],[748,166],[766,180]],'#33465e',5);
  d.box('detail-hull-stripe','Hull / stripe',262,700,476,16,8,'#fdf3dc',{appearance:{opacity:.7}});
  break;
 case 'airplane':
  for(let i=0;i<7;i++)dot('window-'+i,'Window / cabin '+(i+1),330+i*58,486,13,'#d8f0f6');
  d.poly('detail-tail-logo','Tail / logo',[[250,360],[306,392],[250,424],[228,392]],'#ffffff',{appearance:{opacity:.85}});
  line('contrail-1','Fuselage / contrail 1',[[150,560],[330,548]],'#ffffff',10);
  line('contrail-2','Fuselage / contrail 2',[[180,610],[360,600]],'#ffffff',8);
  d.oval('detail-cloud-1','Fuselage / cloud 1',180,680,260,84,'#ffffff',{appearance:{opacity:.92}});
  d.oval('detail-cloud-2','Fuselage / cloud 2',600,700,300,92,'#ffffff',{appearance:{opacity:.88}});
  dot('beacon','Fuselage / beacon',520,438,11,'#e87a6a');
  break;
 case 'book':
  [452,508].forEach((y,i)=>d.box('detail-text-l-'+i,'Page / text line extra L'+(i+1),286,y,152,15,7,'#8a94a0',{appearance:{opacity:.5}}));
  [402,458,514].forEach((y,i)=>d.box('detail-text-r-'+i,'Page / text line extra R'+(i+1),564,y,152,15,7,'#8a94a0',{appearance:{opacity:.5}}));
  d.box('detail-illustration','Page / illustration',596,300,96,76,10,a.light,{gradient:grad('#ffffff',a.light,120),appearance:{opacity:.9}});
  spark('sparkle-1','Book cover / sparkle 1',238,238,24);spark('sparkle-2','Book cover / sparkle 2',772,238,19);
  d.poly('detail-ribbon-tail','Bookmark / tail',[[648,700],[688,700],[668,786]],'#c84b54',{gradient:grad('#e87a6a','#a83a44')});
  break;
 case 'smartphone':
  d.box('detail-status','Screen / status bar',364,196,272,26,13,'#ffffff',{appearance:{opacity:.35}});
  d.box('detail-widget','Screen / widget',364,244,272,72,18,'#ffffff',{appearance:{opacity:.4}});
  ['#7fb069','#e8bd62','#c9a0c8'].forEach((c,i)=>d.box('detail-app-icon-'+i,'Screen / app icon extra '+(i+1),380+i*89,536,63,63,17,c,{gradient:grad('#ffffff',c,120)}));
  [420,500,580].forEach((x,i)=>dot('dock-dot-'+i,'Screen / dock dot '+(i+1),x,765,16,'#ffffff',.9));
  d.box('detail-speaker','Phone body / speaker',462,842,76,9,4,'#71839a');
  break;
 case 'laptop':
  for(let i=0;i<8;i++)d.box('detail-key-'+i,'Keyboard base / key '+(i+1),300+i*52,606,38,20,6,'#54687c',{appearance:{opacity:.65}});
  ['#e87a6a','#e8bd62','#7fb069'].forEach((c,i)=>dot('window-button-'+i,'Screen / window button '+(i+1),282+i*36,222,10,c));
  [420,500,580].forEach((x,i)=>d.box('detail-dock-icon-'+i,'Screen / dock icon '+(i+1),x,486,44,44,12,'#ffffff',{appearance:{opacity:.85}}));
  d.box('detail-logo','Keyboard base / logo',486,640,28,28,8,a.base,{gradient:grad(a.light,a.base,120)});
  break;
 case 'coin':
  for(let i=0;i<8;i++){const t=i*Math.PI/4+Math.PI/8;dot('rim-dot-extra-'+i,'Coin / rim dot extra '+(i+1),500+196*Math.cos(t),428+196*Math.sin(t),9,a.dark,.65);}
  spark('sparkle-1','Coin / sparkle 1',238,238,26);spark('sparkle-2','Coin / sparkle 2',782,300,20);spark('sparkle-3','Coin / sparkle 3',720,640,22);
  line('edge-line-1','Coin / edge line 1',[[330,620],[470,668]],a.dark,6);
  line('edge-line-2','Coin / edge line 2',[[560,656],[684,596]],a.dark,6);
  break;
 case 'chart':
  [[326,540],[451,450],[576,350],[698,230]].forEach(([x,y],i)=>d.box('detail-bar-cap-'+i,'Bar / cap '+(i+1),x-41,y-18,82,18,8,a.light,{gradient:grad('#ffffff',a.light)}));
  [370,510,650].forEach((y,i)=>d.box('detail-gridline-'+i,'Gridline / extra '+(i+1),255,y,502,7,3,'#7d8f9c',{appearance:{opacity:.16}}));
  [[210,206],[790,206],[210,794],[790,794]].forEach(([x,y],i)=>dot('panel-screw-'+i,'Chart panel / screw '+(i+1),x,y,9,'#9db0bc'));
  spark('sparkle','Trend line / sparkle',762,168,22);
  break;
 case 'heart':
  line('pulse-glow','Pulse line / glow',[[328,455],[420,455],[455,382],[505,528],[540,438],[576,455],[676,455]],'#ffffff',24);
  [[300,640],[700,640],[500,150]].forEach(([x,y],i)=>spark('sparkle-extra-'+i,'Sparkle / extra '+(i+1),x,y,20));
  d.oval('detail-badge-ring','Medical badge / ring',632,582,180,180,'none',{stroke:a.light,width:7,appearance:{opacity:.6}});
  [[352,352],[648,352]].forEach(([x,y],i)=>dot('cheek-'+i,'Heart / cheek '+(i+1),x,y,18,'#ffffff',.35));
  break;
 case 'globe':
  [[380,470],[620,520],[500,340]].forEach(([x,y],i)=>d.oval('detail-cloud-wisp-'+i,'Globe / cloud wisp '+(i+1),x-70,y-20,140,40,'#ffffff',{appearance:{opacity:.55}}));
  [[210,240],[800,220],[760,560]].forEach(([x,y],i)=>spark('star-'+i,'Globe / star '+(i+1),x,y,18));
  d.poly('detail-continent-5','Globe / continent 5',[[330,520],[392,500],[420,548],[372,596],[322,566]],'#6d9a68',{gradient:grad('#93b984','#46684a',115)});
  [430,500,570].forEach((x,i)=>dot('stand-screw-'+i,'Stand / screw '+(i+1),x,822,8,'#d8e2e8'));
  break;
 case 'gear':
  for(let i=0;i<6;i++){const t=i*Math.PI/3;dot('bolt-'+i,'Hub / bolt '+(i+1),500+104*Math.cos(t),470+104*Math.sin(t),13,'#334254');}
  spark('sparkle-1','Gear ring / sparkle 1',252,300,22);spark('sparkle-2','Gear ring / sparkle 2',768,640,19);
  d.oval('detail-small-hole','Small gear / centre hole',714,244,48,48,'#f7f2e4',{gradient:grad('#ffffff','#dccdb2',120)});
  line('motion-arc-1','Gear ring / motion arc 1',[[250,360],[300,268],[420,214]],a.light,9);
  line('motion-arc-2','Gear ring / motion arc 2',[[750,580],[700,672],[580,726]],a.light,9);
  break;
 case 'farm':
  [220,360,640,780].forEach((x,i)=>line('crop-tuft-'+i,'Field / crop tuft '+(i+1),[[x,806],[x-14,756],[x+2,806],[x+18,762]],'#46684a',8));
  [300,610].forEach((x,i)=>d.box('detail-fence-post-'+i,'Fence / post extra '+(i+1),x,668,24,92,7,'#7a5233',{gradient:grad('#a06c42','#5a3820',0)}));
  [350,410,550,610].forEach((x,i)=>line('barn-plank-'+i,'Barn / plank '+(i+1),[[x,470],[x,660]],'#7e4230',5));
  d.poly('detail-path','Field / dirt path',[[452,850],[488,672],[520,672],[560,850]],'#d9c49a',{gradient:grad('#ecd9b2','#bfa078'),appearance:{opacity:.9}});
  spark('sun-sparkle','Barn / sparkle',238,300,22);
  break;
 case 'brain':
  [[420,360,500,330],[580,360,500,330],[420,500,500,530],[580,500,500,530]].forEach(([x1,y1,x2,y2],i)=>
   line('fold-extra-'+i,'Brain fold / extra '+(i+1),[[x1,y1],[(x1+x2)/2,y1-26],[x2,y2]],a.dark,8));
  [[360,330],[500,300],[640,330],[430,470],[570,470]].forEach(([x,y],i)=>dot('node-'+i,'Brain / node '+(i+1),x,y,12,'#ffffff',.85));
  line('link-1','Brain / link 1',[[360,330],[500,300],[640,330]],'#ffffff',5);
  line('link-2','Brain / link 2',[[430,470],[570,470]],'#ffffff',5);
  break;
 case 'shield':
  [[420,252],[580,252],[500,724]].forEach(([x,y],i)=>dot('rivet-'+i,'Shield / rivet '+(i+1),x,y,11,'#ffffff',.85));
  [0,1,2].forEach(i=>{d.oval('detail-laurel-l-'+i,'Shield / laurel left '+(i+1),222,600-i*76,54,30,'#5f8a5e',{gradient:grad('#93b984','#46684a',115)});
   d.oval('detail-laurel-r-'+i,'Shield / laurel right '+(i+1),724,600-i*76,54,30,'#5f8a5e',{gradient:grad('#93b984','#46684a',65)});});
  d.box('detail-banner','Shield / banner',388,692,224,42,16,'#f2e3c8',{gradient:grad('#fff6dc','#d9c49a')});
  spark('sparkle','Shield / sparkle',782,238,22);
  break;
 case 'speech':
  [[378,418],[500,418],[622,418]].forEach(([x,y],i)=>dot('dot-ring-'+i,'Speech bubble / dot ring '+(i+1),x,y,34,a.light,.5));
  d.oval('detail-small-bubble-1','Speech bubble / small bubble 1',196,596,120,84,a.light,{gradient:grad('#ffffff',a.light,115),appearance:{opacity:.9}});
  d.oval('detail-small-bubble-2','Speech bubble / small bubble 2',700,620,96,68,a.base,{gradient:grad(a.light,a.base,115),appearance:{opacity:.85}});
  spark('sparkle-1','Speech bubble / sparkle 1',238,238,22);spark('sparkle-2','Speech bubble / sparkle 2',786,300,18);
  break;
 case 'pin':
  d.oval('detail-compass','Map / compass ring',726,668,84,84,'none',{stroke:a.dark,width:6,appearance:{opacity:.55}});
  line('compass-needle','Map / compass needle',[[768,684],[768,736]],a.dark,7);
  dot('marker-extra-1','Map / marker extra 1',272,640,14,'#c84b54');
  dot('marker-extra-2','Map / marker extra 2',700,520,14,'#4379c8');
  line('route','Map / route',[[272,640],[420,580],[560,610],[700,520]],a.dark,6);
  spark('sparkle-1','Map pin / sparkle 1',262,262,22);spark('sparkle-2','Map pin / sparkle 2',752,300,18);
  break;
 case 'magnifier':
  [0,1,2].forEach(i=>line('grip-'+i,'Handle / grip line '+(i+1),[[640+i*36,640+i*36],[700+i*36,580+i*36]],'#3a2a22',8));
  [[380,380],[500,470],[420,560]].forEach(([x,y],i)=>dot('searched-dot-'+i,'Lens / searched dot '+(i+1),x,y,16,a.light,.8));
  spark('sparkle-1','Lens / sparkle 1',300,268,22);spark('sparkle-2','Lens / sparkle 2',640,300,18);
  d.oval('detail-lens-ring','Lens / inner ring',300,230,340,340,'none',{stroke:'#ffffff',width:6,appearance:{opacity:.5}});
  break;
 case 'key':
  d.box('detail-tooth-extra-1','Key tooth / extra 1',636,476,42,84,10,a.base,{gradient:grad(a.light,a.dark)});
  dot('tooth-dot','Key tooth / dot',749,640,13,a.light,.85);
  d.oval('detail-bow-ring','Key bow / inner ring',196,346,188,188,'none',{stroke:a.dark,width:8,appearance:{opacity:.45}});
  spark('sparkle-3','Key / sparkle 3',500,238,20);
  [560,640].forEach((x,i)=>dot('shaft-dot-'+i,'Key shaft / dot '+(i+1),x,438,10,a.dark,.7));
  break;
 case 'trophy':
  [0,1,2].forEach(i=>{d.oval('detail-laurel-l-'+i,'Laurel / leaf left '+(i+1),204,640-i*64,58,32,'#5f8a5e',{gradient:grad('#93b984','#46684a',115)});
   d.oval('detail-laurel-r-'+i,'Laurel / leaf right '+(i+1),738,640-i*64,58,32,'#5f8a5e',{gradient:grad('#93b984','#46684a',65)});});
  d.box('detail-cup-band','Trophy cup / band',402,540,196,22,11,a.dark,{appearance:{opacity:.45}});
  d.box('detail-plaque-line','Trophy base / plaque line',452,782,96,10,5,'#f2e3c8',{appearance:{opacity:.9}});
  [[300,180],[700,180],[500,120]].forEach(([x,y],i)=>spark('confetti-'+i,'Trophy cup / confetti '+(i+1),x,y,18,i%2?'#c84b54':'#4379c8'));
  break;
 case 'river':
  [150,820].forEach((x,i)=>line('reed-extra-'+i,'Reed / extra '+(i+1),[[x,812],[x+(i?-18:18),700]],'#46684a',9));
  [430,500,570].forEach((x,i)=>line('ripple-'+i,'River / ripple '+(i+1),[[x,770+i*36],[x+76,770+i*36]],'#ffffff',7));
  d.oval('detail-tree-canopy-2','Tree / canopy extra',176,500,132,112,'#54805a',{gradient:grad('#86ad7c','#3e6244',115)});
  d.poly('detail-tree-trunk-2','Tree / trunk extra',[[232,596],[252,596],[258,690],[226,690]],'#7c5233',{gradient:grad('#a06c42','#5a3820',0)});
  line('bird-1','River / bird 1',[[360,150],[380,134],[400,150]],'#33465e',6);
  line('bird-2','River / bird 2',[[620,116],[636,104],[652,116]],'#33465e',5);
  break;
 }
}


/** Designed-family subjects (2026-12-22 improve): matched-parts animal
 * families placed as one deliberate composition in the frame. */
function animalFamilySubject(kind:AnimalFamilyKind){
 return (d:Drawing):VectorGenerationContract['parts']=>{
  const paths=buildAnimalFamily(kind,{x:140,y:170,w:720,h:660});
  const counts=new Map<string,number>();
  paths.forEach((path,i)=>{
   const part=path.name.split(' / ')[0];
   if(!/highlight|glow|shadow/i.test(path.name))counts.set(part,(counts.get(part)??0)+1);
   d.addPath({...path,pathId:kind+'-'+i});
  });
  return [...counts.entries()].map(([name,count])=>({name,minPaths:count}));
 };
}
const bird=animalFamilySubject('bird');
const deer=animalFamilySubject('deer');
const butterfly=animalFamilySubject('butterfly');

/** Designed nature families (2026-12-22 improve) as subject composers:
 * one curve language, matched parts, human proportions. */
function natureSubject(family:keyof typeof defaultNaturePalettes,build:(box:{x:number;y:number;w:number;h:number},palette:{main:string;shade:string;light:string;accent:string;detail:string})=>VectorPath[],box:{x:number;y:number;w:number;h:number}){
 return (d:Drawing):VectorGenerationContract['parts']=>{
  const a=d.brief.accent;
  const base=family==='house'
   ?{main:'#c25e3a',shade:'#7e3524',light:'#f2c14e',accent:'#a83e28',detail:'#3f6b34'}
   :defaultNaturePalettes[family];
  // Accent prompt colour tints the family palette (a purple tree reads
  // purple) while the family's graded relationships stay intact.
  const palette={...base,main:mix(base.main,a.base,.32),shade:mix(base.shade,a.dark,.22)};
  d.shadow(box.x+50,box.y+box.h-34,box.w-100,36);
  const rename=(name:string)=>{
   if(family==='tree'){
    if(/canopy|fruit/.test(name))return name.replace('Tree / ','Canopy / ');
    return name.replace('Tree / ','Trunk / ');
   }
   if(family==='sun'){
    if(/disc/.test(name))return name.replace('Sun / ','Sun disc / ');
    return name.replace('Sun / ','Sun ray / ');
   }
   if(family==='house'&&/roof/.test(name))return name.replace('House / ','Roof / ');
   return name;
  };
  const paths=build(box,palette).map(path=>({...path,name:rename(path.name)}));
  // Designed ground detail around the subject (clustered, intent-placed)
  // lifts detail density; the sun gets cloud family + ray dots instead.
  if(family==='sun'){
   paths.push({name:'Cloud / left',nodes:designedCloudNodes(90,700,330,140),closed:true,fill:'#f4f8fb',stroke:'none',width:0});
   paths.push({name:'Cloud / right',nodes:designedCloudNodes(600,740,320,130,true),closed:true,fill:'#e8f1f6',stroke:'none',width:0});
   for(let i=0;i<12;i++){
    const t=i*Math.PI/6;
    paths.push({name:'Sun ray / dot '+(i+1),nodes:[{x:500+330*Math.cos(t),y:410+330*Math.sin(t)}].flatMap(c=>[
     {x:c.x-13,y:c.y},{x:c.x,y:c.y-13},{x:c.x+13,y:c.y},{x:c.x,y:c.y+13}]),closed:true,
     fill:i%2?a.light:a.base,stroke:'none',width:0});
   }
  }else{
   const detail=groundDetail(groundDetailPalette(scenePalettes.day),
    {x:40,y:box.y+box.h-190,width:920,height:190},
    {subjectX:500,baselineY:box.y+box.h-20,density:.55,path:false,framingLeaves:false,wind:.3,lightX:760});
   const capped=detail.filter((_,i)=>i%2===0).slice(0,20);
   paths.push(...capped.map(path=>({...path,name:path.name.replace('Ground detail','Ground')})));
  }
  const counts=new Map<string,number>();
  paths.forEach((path,i)=>{
   const part=path.name.split(' / ')[0];
   if(!/highlight|glow|shadow/i.test(path.name))counts.set(part,(counts.get(part)??0)+1);
   d.addPath({...path,pathId:'nature-'+i});
  });
  return [...counts.entries()].map(([name,count])=>({name,minPaths:count}));
 };
}
const designedTreeSubject=natureSubject('tree',(b,p)=>designedTree(b,p),{x:170,y:110,w:660,h:760});
const designedMountainSubject=natureSubject('mountain',(b,p)=>designedMountain(b,p),{x:90,y:170,w:820,h:680});
const designedSunSubject=natureSubject('sun',(b,p)=>designedSun(b,p),{x:220,y:130,w:560,h:560});
const designedHouseSubject=natureSubject('house',(b,p)=>designedHouse(b,p),{x:150,y:150,w:700,h:720});
const designedRiverSubject=natureSubject('river',(b,p)=>designedRiver(b,p),{x:110,y:180,w:780,h:680});
const composers={bird,deer,butterfly,tree:designedTreeSubject,mountain:designedMountainSubject,sun:designedSunSubject,house:designedHouseSubject,river:designedRiverSubject,camera,rocket,plant,clock,bulb,satellite,person,wave,cloud,city,bridge,factory,car,train,boat,airplane,book,smartphone,laptop,coin,chart,heart,globe,gear,farm,brain,shield,speech,pin,magnifier,key,trophy,...animalBuilders,...peopleBuilders,...worldBuilders} as Record<Subject,(d:Drawing)=>VectorGenerationContract['parts']>;

/** Named animatable layer groups: one group per requirement part (longest
 * name match wins), so motion can move/parallax whole parts smoothly. */
function layerGroups(d:Drawing,parts:readonly {name:string}[]){
 const names=[...new Set(['Ground shadow',...parts.map(part=>part.name)])]
  .sort((x,y)=>y.length-x.length);
 const byPart=new Map<string,string[]>();
 for(const command of d.commands){
  const name=command.kind==='primitive'?command.name:command.path.name;
  const id=command.kind==='primitive'?command.id:command.path.pathId;
  if(!id)continue;
  const part=names.find(n=>name===n||name.startsWith(n+' / '));
  if(!part)continue;
  byPart.set(part,[...(byPart.get(part)??[]),id]);
 }
 return [...byPart.entries()].filter(([,members])=>members.length>=2).slice(0,20)
  .map(([name,members])=>({id:'group-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),name,members}));
}
/** Semantic part colors (main) change only the named native paths/paints,
 * after the flat grading pass, so geometry and unrelated paints are untouched.
 * Paint stacks keep their pattern/edge paints; only fill/gradient paints recolor. */
function applyAssignedPartColors(d:Drawing,parts:VectorGenerationContract['parts'][number][]){
 for(const {rule,accent} of d.brief.partColors){
  const matches=d.commands.filter(c=>rule.targets.test(c.kind==='primitive'?c.id:c.path.pathId??''));
  if(!matches.length)throw Error('The requested colored part is not supported by this drawing.');
  for(const command of matches){
   const paint=(command.kind==='primitive'?command.style:command.path) as Paint;
   if(paint.paintStack){
    paint.paintStack=paint.paintStack.map(entry=>{
     if(entry.kind==='fill')return {...entry,color:accent.base};
     if(entry.kind==='gradient')return {...entry,gradient:{kind:'linear' as const,angle:90,stops:[{offset:0,color:accent.light},{offset:1,color:accent.base}]}};
     return entry;
    });
   }else if(paint.fill==='none'){
    if(paint.stroke!=='none'&&paint.width>0)paint.stroke=accent.base;
   }else{
    paint.fill=accent.base;
    if(paint.gradient)paint.gradient=grad(accent.light,accent.base);
   }
  }
  const index=parts.findIndex(part=>part.name===rule.requirement);
  if(index<0)parts.push({name:rule.requirement,colors:[accent.base]});
  else parts[index]={...parts[index],colors:[accent.base]};
 }
}
function planSingleVectorPrompt(prompt:string,detail=true):VectorDrawingDirection{
 // VectorForge brain (2026-12-24): subjects beyond the 105 families
 // (dog first) are decomposed and drawn by the illustration brain
 // instead of erroring. Supported-family prompts never reach it, so
 // existing drawings are unchanged; unknown subjects still throw.
 if(vectorForgeBrainKnows(prompt))return planVectorForgeBrainPrompt(prompt);
 const brief=interpretVectorPrompt(prompt),drawing=new Drawing(brief);
 const parts=[...composers[brief.subject](drawing)];
 if(detail)detailLayers(drawing);
 applyGradingLayers(drawing);
 applyAssignedPartColors(drawing,parts);
 return {version:1,title:brief.subject[0].toUpperCase()+brief.subject.slice(1)+' illustration',description:brief.prompt,commands:drawing.commands,groups:layerGroups(drawing,parts),requirements:{parts}};
}
type Slot={left:number;top:number;right:number;bottom:number};
/** Counted subject phrase ("two elephants", "three red scooters"):
 * that many copies side by side. Plural 105 names singularise
 * ("trees" -> "tree") so count works for the 105 too. Returns null
 * when the phrase is not one countable subject. */
function planCountedVectorPrompt(prompt:string,detail=true):VectorDrawingDirection|null{
 const m=prompt.trim().match(/^(?:a\s+)?(twenty-eight|twenty eight|twenty-seven|twenty seven|twenty-six|twenty six|twenty-five|twenty five|twenty-four|twenty four|twenty-three|twenty three|twenty-two|twenty two|twenty-one|twenty one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|pair of)\s+(.+?)\.?$/i);
 if(!m)return null;
 // Count + two accessories ("three gorillas with a red bow and
 // blue glasses"): the "and" joins accessories, not subjects.
 if(/\bnext to\b/i.test(m[2]))return null;
 if(/\band\b/i.test(m[2])&&!/\b(scarf|scarves|bow|bows|glasses|sunglasses|collar|collars|bandana|bandanas|necklace|necklaces)\b[^.]*\band\b[^.]*\b(scarf|scarves|bow|bows|glasses|sunglasses|collar|collars|bandana|bandanas|necklace|necklaces)\b/i.test(m[2]))return null;
 // Count + pose + two/three accessories stays counted (round 11):
 // commas between accessories are not subject separators.
 if(/,/i.test(m[2])&&!/\b(scarf|scarves|bow|bows|glasses|sunglasses|collar|collars|bandana|bandanas|necklace|necklaces)\b[^.]*,[^.]*\b(scarf|scarves|bow|bows|glasses|sunglasses|collar|collars|bandana|bandanas|necklace|necklaces)\b/i.test(m[2]))return null;
 const count=m[1].toLowerCase()==='pair of'?2:{'twenty-eight':28,'twenty eight':28,'twenty-seven':27,'twenty seven':27,'twenty-six':26,'twenty six':26,'twenty-five':25,'twenty five':25,'twenty-four':24,'twenty four':24,'twenty-three':23,'twenty three':23,'twenty-two':22,'twenty two':22,'twenty-one':21,'twenty one':21,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20}[m[1].toLowerCase() as 'twenty-eight'|'twenty eight'|'twenty-seven'|'twenty seven'|'twenty-six'|'twenty six'|'twenty-five'|'twenty five'|'twenty-four'|'twenty four'|'twenty-three'|'twenty three'|'twenty-two'|'twenty two'|'twenty-one'|'twenty one'|'two'|'three'|'four'|'five'|'six'|'seven'|'eight'|'nine'|'ten'|'eleven'|'twelve'|'thirteen'|'fourteen'|'fifteen'|'sixteen'|'seventeen'|'eighteen'|'nineteen'|'twenty'];
 const rest=m[2].trim();
 const singular=rest.replace(/\b(\w+?)(ies|(s|x|z|ch|sh)es|s)\b$/i,(_w,stem,suf)=>suf.toLowerCase()==='ies'?stem+'y':stem);
 for(const text of [rest,singular]){
  try{
   const one=planSingleVectorPrompt(text,detail);
   const copies=Array.from({length:count},()=>one);
   if(copies.reduce((n,d)=>n+d.commands.length,0)<=MAX_VECTOR_PATHS)
    return composeScene(prompt,copies,'side by side',count===3);
   const light=planSingleVectorPrompt(text,false);
   return composeScene(prompt,Array.from({length:count},()=>light),'side by side',count===3);
  }catch{/* try singular */}
 }
 return null;
}
/** Bengali/Hindi counted phrase in the planner prompt itself
 * ("দুটি হাতি", "তিনটি লাল স্কুটার", "दो गोरिल्ला"): count word +
 * optional colour + subject word, mapped to the English subject the
 * planner/brain draws. Round 7. */
const BN_HI_COUNT_SUBJECTS:Record<string,string>={'হাতি':'elephant','স্কুটার':'scooter','কুকুর':'dog','বিড়াল':'cat','খরগোশ':'rabbit','গরিলা':'gorilla','কোয়ালা':'koala','গাছ':'tree','বাড়ি':'house','বাঘ':'tiger','সিংহ':'lion','ভালুক':'bear','পেঙ্গুইন':'penguin','কচ্ছপ':'turtle','ছাতা':'umbrella','সাইকেল':'bicycle','ট্রাক্টর':'tractor','ট্রাক':'truck','বাস':'bus','শ্লথ':'sloth','টুকান':'toucan','বাদুড়':'bat','জলহস্তী':'hippo','গণ্ডার':'rhinoceros','চিতা':'cheetah','চিতাবাঘ':'leopard','লাল পান্ডা':'red panda','মিরক্যাট':'meerkat','বুনো শূকর':'warthog','গিরগিটি':'chameleon','কুমড়ো':'pumpkin','ভুট্টা':'corn','পর্কুপাইন':'porcupine','আবর্জনার ট্রাক':'garbage truck','সেলাই মেশিন':'sewing machine','টাইপরাইটার':'typewriter','প্লাটিপাস':'platypus','পেলিক্যান':'pelican','ক্রেন ট্রাক':'crane truck','গ্রামোফোন':'gramophone','লণ্ঠন':'lantern','হারিকেন':'lantern','নারকেল':'coconut','ব্রকলি':'broccoli','ওয়ালরাস':'walrus','পাফিন':'puffin','ফর্কলিফ্ট':'forklift','ঝারি':'watering can','পানি দেওয়ার ঝারি':'watering can','ফুলকপি':'cauliflower','ট্রাফিক লাইট':'traffic light','প্যারাশুট':'parachute','মুস':'moose','কিউই পাখি':'kiwi','কিউই':'kiwi','বুলডোজার':'bulldozer','ঠেলাগাড়ি':'wheelbarrow','দাদু ঘড়ি':'grandfather clock','নাগরদোলা':'ferris wheel','বেগুন':'eggplant','বল্গাহরিণ':'reindeer','প্যাঙ্গোলিন':'pangolin','রোড রোলার':'road roller','এয়ারশিপ':'airship','স্যাক্সোফোন':'saxophone','জলকল':'watermill','পানিকল':'watermill','পিঁপড়েখেকো':'anteater','নারহোয়াল':'narwhal','তুষার লাঙল':'snowplow','বরফ সরানো গাড়ি':'snowplow','কেবল কার':'cable car','বেহালা':'violin','ডাচ বায়ুকল':'dutch windmill','পুরনো বায়ুকল':'dutch windmill','हाथी':'elephant','स्कूटर':'scooter','कुत्ता':'dog','बिल्ली':'cat','खरगोश':'rabbit','गोरिल्ला':'gorilla','कोआला':'koala','पेड़':'tree','घर':'house','बाघ':'tiger','शेर':'lion','भालू':'bear','स्लॉथ':'sloth','चीता':'cheetah','तेंदुआ':'leopard','लाल पांडा':'red panda','कद्दू':'pumpkin','मक्का':'corn','प्लेटिपस':'platypus','पेलेकन':'pelican','क्रेन ट्रक':'crane truck','ग्रामोफोन':'gramophone','लालटेन':'lantern','नारियल':'coconut','ब्रोकली':'broccoli','वालरस':'walrus','पफिन':'puffin','फोर्कलिफ्ट':'forklift','हज़ारा':'watering can','फूलगोभी':'cauliflower','ट्रैफिक लाइट':'traffic light','पैराशूट':'parachute','मूस':'moose','कीवी':'kiwi','बुलडोज़र':'bulldozer','ठेला':'wheelbarrow','ठेले':'wheelbarrow','दादा घड़ी':'grandfather clock','झूला चक्र':'ferris wheel','बैंगन':'eggplant','बारहसिंगा':'reindeer','पैंगोलिन':'pangolin','रोड रोलर':'road roller','हवाई पोत':'airship','सैक्सोफोन':'saxophone','पनचक्की':'watermill','चींटीखोर':'anteater','नारव्हाल':'narwhal','बर्फ़ हल':'snowplow','केबल कार':'cable car','वायलिन':'violin','डच पवन चक्की':'dutch windmill','আলপাকা':'alpaca','অ্যাক্সোলটল':'axolotl','ডাম্প ট্রাক':'dump truck','হার্প':'harp','অ্যাকর্ডিয়ন':'accordion','গ্রিনহাউস':'greenhouse','अल्पाका':'alpaca','एक्सोलोटल':'axolotl','डंप ट्रक':'dump truck','हार्प':'harp','अकॉर्डियन':'accordion','ग्रीनहाउस':'greenhouse','काँचघर':'greenhouse','ক্যাপিবারা':'capybara','কোয়োকা':'quokka','টো ট্রাক':'tow truck','ব্যাঞ্জো':'banjo','ক্যারোসেল':'carousel','মেরি-গো-রাউন্ড':'carousel','ইগলু':'igloo','ওমব্যাট':'wombat','পাতা সিড্রাগন':'leafy seadragon','সিড্রাগন':'leafy seadragon','কংক্রিট পাম্প':'concrete pump','ম্যান্ডোলিন':'mandolin','বাম্পার কার':'bumper car','টিপি':'teepee','वॉम्बैट':'wombat','पत्ती सीड्रैगन':'leafy seadragon','कंक्रीट पंप':'concrete pump','मैंडोलिन':'mandolin','बम्पर कार':'bumper car','टीपी':'teepee','कैपीबारा':'capybara','क्वोका':'quokka','टो ट्रक':'tow truck','बैंजो':'banjo','कैरोसेल':'carousel','मेरी-गो-राउंड':'carousel','इग्लू':'igloo','আর্ডভার্ক':'aardvark','কাটলফিশ':'cuttlefish','অ্যাসফল্ট পেভার':'asphalt paver','রাস্তা পাকা করার মেশিন':'asphalt paver','উকুলেলে':'ukulele','গো-কার্ট':'go-kart','গো কার্ট':'go-kart','ইয়ুর্ট':'yurt','आर्डवार्क':'aardvark','कटलफिश':'cuttlefish','अस्फाल्ट पेवर':'asphalt paver','सड़क बनाने की मशीन':'asphalt paver','उकुलेले':'ukulele','गो-कार्ट':'go-kart','गो कार्ट':'go-kart','यर्ट':'yurt','নামবাট':'numbat','স্কুইড':'squid','মোটর গ্রেডার':'motor grader','হারমোনিকা':'harmonica','মাউথ অর্গান':'harmonica','স্নোমোবাইল':'snowmobile','রাউন্ডহাউস':'roundhouse','नंबैट':'numbat','स्क्विड':'squid','मोटर ग्रेडर':'motor grader','हारमोनिका':'harmonica','स्नो मोबाइल':'snowmobile','राउंडहाउस':'roundhouse','একিডনা':'echidna','নটিলাস':'nautilus','কম্বাইন হারভেস্টার':'combine harvester','কনসার্টিনা':'concertina','জেট স্কি':'jet ski','পানির টাওয়ার':'water tower','জলের ট্যাংক':'water tower','एकिडना':'echidna','नॉटिलस':'nautilus','कंबाइन हार्वेस्टर':'combine harvester','कॉन्सर्टिना':'concertina','जेट स्की':'jet ski','पानी की टंकी':'water tower','वाटर टावर':'water tower','ওকাপি':'okapi','মাডস্কিপার':'mudskipper','স্নো গ্রুমার':'snow groomer','পিস্ট বাশার':'snow groomer','হার্ডি-গার্ডি':'hurdy-gurdy','হোভারক্রাফট':'hovercraft','শস্য সাইলো':'grain silo','ओकापी':'okapi','मडस्किपर':'mudskipper','स्नो ग्रूमर':'snow groomer','पिस्ट बाशर':'snow groomer','हर्डी-गर्डी':'hurdy-gurdy','होवरक्राफ्ट':'hovercraft','अनाज साइलो':'grain silo','টাপির':'tapir','ফেনেক শিয়াল':'fennec fox','ফেনেক':'fennec fox','রোড সুইপার':'road sweeper','রাস্তা পরিষ্কারের গাড়ি':'road sweeper','চেরি পিকার':'cherry picker','ডালসিমার':'dulcimer','কালিম্বা':'kalimba','टापिर':'tapir','फेनेक लोमड़ी':'fennec fox','फेनेक':'fennec fox','रोड स्वीपर':'road sweeper','सड़क सफ़ाई गाड़ी':'road sweeper','चेरी पिकर':'cherry picker','डलसीमर':'dulcimer','कलिंबा':'kalimba','বিণ্টুরং':'binturong','সার্ভাল':'serval','পানির ট্রাক':'water truck','জলের ট্রাক':'water truck','সিজার লিফট':'scissor lift','এরহু':'erhu','স্টিলপ্যান':'steelpan','স্টিল প্যান':'steelpan','बिंटुरोंग':'binturong','सर्वाल':'serval','पानी का ट्रक':'water truck','वाटर ट्रक':'water truck','सीज़र लिफ्ट':'scissor lift','कैंची लिफ्ट':'scissor lift','एरहू':'erhu','स्टीलपैन':'steelpan','ফোসা':'fossa','फोसा':'fossa','কারাকাল':'caracal','काराकल':'caracal','ভ্যাকুয়াম ট্রাক':'vacuum truck','वैक्यूम ट्रक':'vacuum truck','টেলিহ্যান্ডলার':'telehandler','टेलीहैंडलर':'telehandler','শামিসেন':'shamisen','शमिसेन':'shamisen','কাহোন':'cajon','काहोन':'cajon','সিভেট':'civet','सिवेट':'civet','মার্গে':'margay','मारगे':'margay','হাইড্রো এক্সকাভেটর':'hydro excavator','हाइड्रो एक्सकेवेटर':'hydro excavator','রাফ-টেরেইন ক্রেন':'rough-terrain crane','রাফ টেরেইন ক্রেন':'rough-terrain crane','रफ-टेरेन क्रेन':'rough-terrain crane','কোতো':'koto','कोतो':'koto','জেম্বে':'djembe','जेम्बे':'djembe','জেনেট':'genet','जेनेट':'genet','ওসেলট':'ocelot','ओसेलॉट':'ocelot','ক্রলার ক্রেন':'crawler crane','क्रॉलर क्रेन':'crawler crane','সাকশন ড্রেজার':'suction dredger','सक्शन ड्रेजर':'suction dredger','কঙ্গা':'conga','कोंगा':'conga','গায়াগেউম':'gayageum','गायागुम':'gayageum','কিঙ্কাজু':'kinkajou','किंकाजू':'kinkajou','জাগুয়ারুন্ডি':'jaguarundi','जगुआरुंडी':'jaguarundi','রিচ স্ট্যাকার':'reach stacker','रीच स्टैकर':'reach stacker','বাকেট-হুইল এক্সকাভেটর':'bucket-wheel excavator','বাকেট হুইল এক্সকাভেটর':'bucket-wheel excavator','बकेट-व्हील एक्सकेवेटर':'bucket-wheel excavator','बकेट व्हील एक्सकेवेटर':'bucket-wheel excavator','বেরিম্বাউ':'berimbau','बेरिंबाउ':'berimbau','গেওমুঙ্গো':'geomungo','गेओमुंगो':'geomungo','টায়রা':'tayra','टायरा':'tayra','অনসিলা':'oncilla','ऑनसिला':'oncilla','ऑन्सिला':'oncilla','স্ট্র্যাডল ক্যারিয়ার':'straddle carrier','स्ट्रैडल कैरियर':'straddle carrier','ড্র্যাগলাইন এক্সকাভেটর':'dragline excavator','ড্র্যাগলাইন':'dragline excavator','ड्रैगलाइन एक्सकेवेटर':'dragline excavator','ड्रैगलाइन':'dragline excavator','কোরা':'kora','कोरा':'kora','বালাফন':'balafon','बालाफ़ोन':'balafon','बालाफोन':'balafon','অলিঙ্গুইতো':'olinguito','কডকড':'kodkod','রাবার-টায়ার গ্যান্ট্রি ক্রেন':'rubber-tyred gantry crane','গ্যান্ট্রি ক্রেন':'rubber-tyred gantry crane','রোপ শোভেল':'rope shovel','ঙোনি':'ngoni','এমবিরা':'mbira','ओलिंगुइतो':'olinguito','कोडकोड':'kodkod','रबर-टायर गैंट्री क्रेन':'rubber-tyred gantry crane','गैंट्री क्रेन':'rubber-tyred gantry crane','रोप शॉवेल':'rope shovel','न्गोनी':'ngoni','एम्बिरा':'mbira','অলিঙ্গো':'olingo','পাম্পাস বিড়াল':'pampas cat','টার্মিনাল ট্রাক্টর':'terminal tractor','বাকেট চেইন এক্সকাভেটর':'bucket chain excavator','জালাম':'xalam','সানসা':'sansa','ओलिंगो':'olingo','पम्पास बिल्ली':'pampas cat','टर्मिनल ट्रैक्टर':'terminal tractor','बकेट चेन एक्सकेवेटर':'bucket chain excavator','ख़ालाम':'xalam','सांसा':'sansa','রিংটেইল':'ringtail','জিওফ্রে বিড়াল':"geoffroy's cat",'মোবাইল হারবার ক্রেন':'mobile harbour crane','কন্টিনিউয়াস মাইনার':'continuous miner','আকোন্টিং':'akonting','কুন্ডি':'kundi','আন্দিয়ান পাহাড়ি বিড়াল':'andean mountain cat','মেছো বিড়াল':'fishing cat','ফিশিং ক্যাট':'fishing cat','শিপ-টু-শোর ক্রেন':'ship-to-shore crane','লংওয়াল শিয়ারার':'longwall shearer','বোলোন':'bolon','সেপেরেওয়া':'seperewa','एंडियन पहाड़ी बिल्ली':'andean mountain cat','मछुआ बिल्ली':'fishing cat','शिप-टू-शोर क्रेन':'ship-to-shore crane','लॉन्गवॉल शियरर':'longwall shearer','बोलोन':'bolon','सेपेरेवा':'seperewa','মরচে-দাগি বিড়াল':'rusty-spotted cat','চ্যাপ্টা-মাথা বিড়াল':'flat-headed cat','খালি কন্টেইনার হ্যান্ডলার':'empty container handler','রোডহেডার':'roadheader','লিকেম্বে':'likembe','সোকু':'soku','जंग-धब्बेदार बिल्ली':'rusty-spotted cat','चपटे सिर वाली बिल्ली':'flat-headed cat','खाली कंटेनर हैंडलर':'empty container handler','रोडहेडर':'roadheader','लिकेम्बे':'likembe','सोकु':'soku','रिंगटेल':'ringtail','जियोफ्रे बिल्ली':"geoffroy's cat",'मोबाइल हार्बर क्रेन':'mobile harbour crane','कंटीन्यूअस माइनर':'continuous miner','अकोंटिंग':'akonting','कुंडी':'kundi', 'মার্বেল-দাগি বিড়াল':'marbled cat','খয়েরি বিড়াল':'bay cat','লোডেড কন্টেইনার হ্যান্ডলার':'laden container handler','টানেল বোরিং মেশিন':'tunnel boring machine','ক্রার':'krar','মাসেনকো':'masenqo','संगमरमरी बिल्ली':'marbled cat','खैरी बिल्ली':'bay cat','लदा कंटेनर हैंडलर':'laden container handler','सुरंग बोरिंग मशीन':'tunnel boring machine','क्रार':'krar','मासेंको':'masenqo'}; // round 32 subjects (marbled/bay cats, laden handler, TBM, krar, masenqo); round 31 subjects (rusty/flat-headed cats, empty handler, roadheader, likembe, soku) (andean/fishing cats, STS crane, longwall shearer, bolon, seperewa)
const BN_HI_COUNT_COLOURS:Record<string,string>={'লাল':'red','নীল':'blue','সবুজ':'green','হলুদ':'yellow','গোলাপি':'pink','কালো':'black','সাদা':'white','বেগুনি':'purple','কমলা':'orange','সোনালি':'gold','ধূসর':'grey','ফিরোজা':'teal','लाल':'red','नीला':'blue','नीली':'blue','हरा':'green','हरी':'green','पीला':'yellow','पीली':'yellow','गुलाबी':'pink','बैंगनी':'purple','नारंगी':'orange','सुनहरा':'gold','काला':'black','सफ़ेद':'white','फ़िरोज़ी':'teal','রুপালি':'silver','रूपहला':'silver','रुपहला':'silver','বাদামি':'brown','भूरा':'brown','भूरी':'brown','মেরুন':'maroon','मैरून':'maroon','मरून':'maroon','জলপাই':'olive','जैतूनी':'olive','ল্যাভেন্ডার':'lavender','लैवेंडर':'lavender','মিন্ট':'mint','मिंट':'mint','পীচ':'peach','पीच':'peach','প্রবাল':'coral','मूंगा':'coral','मूंगे':'coral','ফিরোজা-সবুজ':'turquoise','फ़िरोज़ी-हरा':'turquoise','অ্যাম্বার':'amber','एम्बर':'amber','ম্যাজেন্টা':'magenta','मैजेंटा':'magenta','ইন্ডিগো':'indigo','इंडिगो':'indigo','সায়ান':'cyan','सियान':'cyan','স্কারলেট':'scarlet','स्कारलेट':'scarlet'}; // round 32: scarlet, twenty-second BN/HI colour (no collision) // round 31: cyan, the twenty-first BN/HI accessory colour (no collision: সায়ান/सियान name no subject)
/** Round 13 substring trap: বেগুনি (purple) contains বেগুন
 * (eggplant) — the colour word must never stage an eggplant. */
const bnHiWordAt=(text:string,word:string):number=>word==='বেগুন'?text.search(/বেগুন(?!ি)/u):word==='बैंगन'?text.search(/बैंगन(?!ी)/u):word==='বাস'?text.search(/বাস(?!্ক)/u):text.indexOf(word); // बैंगनी (purple) contains बैंगन (eggplant); বাস্কেট (basket) contains বাস (bus) — round 21
/** BN/HI subjects in a text, longest word owning overlaps
 * (টো ট্রাক is a tow truck, not also a truck — round 14). */
const bnHiSubjectsIn=(text:string):Set<string>=>{
 const hits=Object.entries(BN_HI_COUNT_SUBJECTS).map(([w,en])=>({w,en,at:bnHiWordAt(text,w)})).filter(h=>h.at>=0);
 return new Set(hits.filter(h=>!hits.some(o=>o!==h&&h.at>=o.at&&h.at+h.w.length<=o.at+o.w.length)).map(h=>h.en));
};
const BN_HI_POSES:Record<string,string>={'ঘুমন্ত':'sleeping','ঘুমিয়ে':'sleeping','ঘুমাচ্ছে':'sleeping','বসা':'sitting','বসে':'sitting','দৌড়ন্ত':'running','দৌড়াচ্ছে':'running','উড়ন্ত':'flying','উড়ছে':'flying','সাঁতার':'swimming','লাফ':'jumping','দুলছে':'swinging','নামাচ্ছে':'lowering','নামছে':'lowering','লাল আলো':'with red light','বাক্স তুলছে':'crate raised','মাটি খুঁড়ছে':'probing','ব্লেড তুলছে':'blade raised','ঘুরছে':'rotating','দুলছে পেন্ডুলাম':'pendulum swinging','গুটিয়ে বল':'curled into a ball','গুটানো':'curled into a ball','রাস্তা সমান করছে':'flattening','সমান করছে':'flattening','ভাসছে':'drifting','বাজছে':'playing','বাজাচ্ছে':'playing','লাফ দিচ্ছে':'jumping','सोता':'sleeping','सोया':'sleeping','सोई':'sleeping','बैठा':'sitting','बैठी':'sitting','दौड़ता':'running','उड़ता':'flying','तैरता':'swimming','कूदता':'jumping','झूलता':'swinging','उतारता':'lowering','उतरता':'lowering','लाल बत्ती':'with red light','बक्सा उठा':'crate raised','मिट्टी खोद रही':'probing','ब्लेड उठा':'blade raised','घूम रहा':'rotating','घूम रही':'rotating','गेंद बना':'curled into a ball','सड़क समतल':'flattening','समतल कर रहा':'flattening','तैर रहा':'drifting','बज रहा':'playing','बजा रहा':'playing','छलांग':'jumping','জিভ বের করে':'tongue-out','জিভ বের':'tongue-out','খুঁড়ছে':'digging','পানি থেকে লাফ':'breaching','বরফ ছিটাচ্ছে':'spraying snow','দুলছে কেবল':'swinging','মাটি ফেলছে':'dumping','जीभ बाहर':'tongue-out','खोद रहा':'digging','पानी से छलांग':'breaching','बर्फ़ उड़ा रहा':'spraying snow','मिट्टी गिरा रहा':'dumping','লাফিয়ে লাফিয়ে':'pronking','उछलता':'pronking','গ্লিসান্ডো':'glissando','ग्लिसांडो':'glissando','বেলো টানা':'bellows stretched','धौंकनी खिंची':'bellows stretched','দরজা খোলা':'door open','दरवाज़ा खुला':'door open','চারা বড় হচ্ছে':'plants growing','पौधे बढ़ रहे':'plants growing','খালি বেড তোলা':'empty bed raised','खाली बेड उठा':'empty bed raised','টো করছে':'towing','टो कर रहा':'towing','পানিতে ভিজছে':'soaking','গরম পানিতে ভিজছে':'soaking','ট্রেমোলো':'tremolo','বুম ঘুরছে':'rotating','ঘুরপাক খাচ্ছে':'rotating','রাস্তা পাকা করছে':'flattening','পেভিং করছে':'flattening','দরজায় আলো জ্বলছে':'door glow','ट्रेमोलो':'tremolo','बूम घूम रहा':'rotating','घूम रही कार':'rotating','सड़क पक्की कर रहा':'flattening','हुक उतार रहा':'hook lowering','हुक उतार':'hook lowering','হুক নামাচ্ছে':'hook lowering','ব্যাঞ্জো বাজাচ্ছে':'strumming','ঘোড়া ছুটছে':'galloping','घोड़े दौड़ रहे':'galloping','দরজায় আলো':'door glow','दरवाज़े पर रोशनी':'door glow','কংক্রিট ঢালছে':'pumping','कंक्रीट डाल रहा':'pumping','ধাক্কা খাচ্ছে':'bumping','टक्कर खा रही':'bumping','पानी में भीग रहा':'soaking','রঙ বদলাচ্ছে':'colour changing','रंग बदल रही':'colour changing','জেট করছে':'jetting','স্ক্রিড নামানো':'screed lowered','ড্রিফট করছে':'drifting','ड्रिफ्ट कर रही':'drifting','জিভ ঝলক':'tongue flicking','जीभ झलक':'tongue flicking','ব্লেড কোণে':'blade angled','ब्लेड तिरछा':'blade angled','বাঁকা সুর':'bend note','मुड़ी धुन':'bend note','টার্নটেবল ঘুরছে':'turntable rotating','टर्नटेबल घूम रहा':'turntable rotating','ফসল কাটছে':'harvesting','फ़सल काट रहा':'harvesting','বেলো চাপা':'bellows pressed','धौंकनी दबी':'bellows pressed','অগার তোলা':'auger raised','ऑगर उठा':'auger raised','স্প্রে করছে':'spraying','स्प्रे कर रही':'spraying','জ্বলজ্বল করছে':'glowing','चमक रहा':'glowing','গভীর খুঁড়ছে':'digging deeper','गहरा खोद':'digging deeper','ঘাড় টানছে':'neck stretching','गर्दन तान रहा':'neck stretching','ব্লেড নামানো':'blade lowered','ब्लेड नीचे':'blade lowered','স্কার্ট ফুলছে':'skirt inflating','स्कर्ट फूल रहा':'skirt inflating','শস্য পড়ছে':'grain pouring','अनाज गिर रहा':'grain pouring','হাতল ঘুরছে':'crank turning','हैंडल घूम रहा':'crank turning','শুঁড় শুঁকছে':'trunk sniffing','कान लगाकर':'ear listening','পেতে শুনছে':'ear listening','কান পেতে':'ear listening','ব্রাশ ঘুরছে':'brush spinning','ब्रश घूम':'brush spinning','বাস্কেট তোলা':'basket raised','बास्केट उठा':'basket raised','হাতুড়ি মারছে':'hammer striking','हथौड़ी मार':'hammer striking','আঙুলে বাজাচ্ছে':'thumb plucking','अंगूठे से':'thumb plucking','सूंड सूंघ':'trunk sniffing','লেজ গুটাচ্ছে':'tail curling','লেজ পেঁচাচ্ছে':'tail curling','पूंछ लपेट':'tail curling','कान घुमा':'ear swivelling','কান ঘোরাচ্ছে':'ear swivelling','পানি ছিটাচ্ছে':'spraying','पानी छिड़क':'spraying','প্ল্যাটফর্ম উঠছে':'platform rising','प्लेटफ़ॉर्म उठ':'platform rising','ছড়ি বাজাচ্ছে':'bow playing','गज बजा':'bow playing','ম্যালেট মারছে':'mallet striking','मैलेट मार':'mallet striking','কান খাড়া':'ears erect','कान खड़े':'ears erect','হোস নামাচ্ছে':'hose lowering','होज़ उतार':'hose lowering','বুম তোলা':'boom raised','बूम उठा':'boom raised','বাচি মারছে':'bachi striking','बाची मार':'bachi striking','হাতে চাপড়':'hand slapping','हाथ थाप':'hand slapping','শুঁকছে':'sniffing','सूंघ रहा':'sniffing','ঝুঁটি খাড়া':'crest raised','कलगी खड़ी':'crest raised','ডালে উঠছে':'climbing','चढ़ रही':'climbing','ওয়ান্ডে পানি':'wand spraying','वैंड छिड़क':'wand spraying','হুক নামাচ্ছে ক্রেন':'hook lowering','क्रेन हुक उतार':'hook lowering','তার টোকা':'plucking','तार छेड़':'plucking','বেস চাপড়':'bass slap','बास थाप':'bass slap','লেজ তোলা':'tail raised','पूंछ उठी':'tail raised','গুঁড়ি মেরে':'prowling','दबे पाँव':'prowling','মাটি ছিটাচ্ছে':'spoil spraying','मिट्टी छिड़क':'spoil spraying','চাপড়':'slapping','थाप':'slapping','কন্টেইনার তোলা':'container raised','कंटेनर उठा':'container raised','চাকা তোলা':'fifth-wheel raised','पहिया उठा':'fifth-wheel raised','কয়লা কাটছে':'cutting','कोयला काट':'cutting','লেজ পেঁচানো':'tail curling','पूंछ लपेटी':'tail curling'}; // round 26 poses
const BN_HI_ACCESSORIES:Record<string,string>={'স্কার্ফ':'scarf','চশমা':'glasses','রোদচশমা':'sunglasses','ব্যান্ডানা':'bandana','কলার':'collar','গলার হার':'necklace','হার':'necklace','বো':'bow','मफलर':'scarf','गुलूबंद':'scarf','चश्मा':'glasses','धनुष':'bow','रिबन':'bow','स्कार्फ़':'scarf','बैंडाना':'bandana','कॉलर':'collar','हार':'necklace'};
/** Read colour/pose/accessory words (BN/HI) out of a phrase in any
 * order. A colour right before an accessory colours the accessory,
 * never the body ("লাল স্কার্ফ পরা গরিলা" is not a red gorilla). */
function bnHiDirectionWords(text:string):{colour:string;pose:string;accessory:string}{
 let colour='',pose='';const accs:string[]=[];let pendingColour='';
 const words=text.split(/\s+/).filter(Boolean);
 for(let i=0;i<words.length;i++){
  const two=words.slice(i,i+2).join(' ');
  // Round 12: two-word poses own their words too ("গুটিয়ে বল",
  // "রাস্তা সমান করছে" is three — its last two match).
  if(BN_HI_POSES[two]){pose=BN_HI_POSES[two];i++;continue;}
  if(BN_HI_ACCESSORIES[two]){accs.push((pendingColour?pendingColour+' ':'')+BN_HI_ACCESSORIES[two]);pendingColour='';i++;continue;}
  const w=words[i].replace(/[।,]/g,'');
  if(BN_HI_COUNT_COLOURS[w]){pendingColour=BN_HI_COUNT_COLOURS[w];continue;}
  if(BN_HI_ACCESSORIES[w]){accs.push((pendingColour?pendingColour+' ':'')+BN_HI_ACCESSORIES[w]);pendingColour='';continue;}
  if(BN_HI_POSES[w]){pose=BN_HI_POSES[w];continue;}
 }
 if(pendingColour)colour=pendingColour;
 const uniq=[...new Set(accs)].slice(0,4); // round 12: four accessories
 return {colour,pose,accessory:uniq.length?' with a '+uniq.join(' and '):''};
}
function planBnHiCountedVectorPrompt(prompt:string,detail=true):VectorDrawingDirection|null{
 const m=prompt.trim().replace(/[।.]$/,'').match(/^(আটাশটি|আটাশটা|আটাশ|সাতাশটি|সাতাশটা|সাতাশ|আটাশটি|আটাশটা|আটাশ|সাতাশটি|সাতাশটা|সাতাশ|ছাব্বিশটি|ছাব্বিশটা|ছাব্বিশ|পঁচিশটি|পঁচিশটা|পঁচিশ|চব্বিশটি|চব্বিশটা|চব্বিশ|তেইশটি|তেইশটা|তেইশ|বাইশটি|বাইশটা|বাইশ|একুশটি|একুশটা|একুশ|কুড়িটি|কুড়িটা|কুড়ি|ঊনিশটি|ঊনিশটা|ঊনিশ|আঠারোটি|আঠারোটা|আঠারো|সতেরোটি|সতেরোটা|সতেরো|দুটি|দুইটা|দুই|তিনটি|তিনটা|তিন|চারটি|চারটা|চার|পাঁচটি|পাঁচটা|পাঁচ|ছয়টি|ছয়টা|ছয়|সাতটি|সাতটা|সাত|আটটি|আটটা|আট|নয়টি|নয়টা|নয়|দশটি|দশটা|দশ|ষোলোটি|ষোলোটা|ষোলো|পনেরোটি|পনেরোটা|পনেরো|চৌদ্দটি|চৌদ্দটা|চৌদ্দ|তেরোটি|তেরোটা|তেরো|বারোটি|বারোটা|বারো|এগারোটি|এগারোটা|এগারো|अट्ठाईस|सत्ताईस|छब्बीस|पच्चीस|चौबीस|तेईस|बाईस|इक्कीस|बीस|उन्नीस|अट्ठारह|अठारह|सत्रह|सोलह|पंद्रह|चौदह|तेरह|बारह|दो|तीन|चार|पाँच|पांच|छह|सात|आठ|नौ|दस|ग्यारह)\s+(.+)$/u);
 if(!m)return null;
 const count={'আটাশটি':28,'আটাশটা':28,'আটাশ':28,'সাতাশটি':27,'সাতাশটা':27,'সাতাশ':27,'ছাব্বিশটি':26,'ছাব্বিশটা':26,'ছাব্বিশ':26,'পঁচিশটি':25,'পঁচিশটা':25,'পঁচিশ':25,'চব্বিশটি':24,'চব্বিশটা':24,'চব্বিশ':24,'তেইশটি':23,'তেইশটা':23,'তেইশ':23,'বাইশটি':22,'বাইশটা':22,'বাইশ':22,'একুশটি':21,'একুশটা':21,'একুশ':21,'কুড়িটি':20,'কুড়িটা':20,'কুড়ি':20,'ঊনিশটি':19,'ঊনিশটা':19,'ঊনিশ':19,'আঠারোটি':18,'আঠারোটা':18,'আঠারো':18,'সতেরোটি':17,'সতেরোটা':17,'সতেরো':17,'দুটি':2,'দুইটা':2,'দুই':2,'তিনটি':3,'তিনটা':3,'তিন':3,'চারটি':4,'চারটা':4,'চার':4,'পাঁচটি':5,'পাঁচটা':5,'পাঁচ':5,'ছয়টি':6,'ছয়টা':6,'ছয়':6,'সাতটি':7,'সাতটা':7,'সাত':7,'আটটি':8,'আটটা':8,'আট':8,'নয়টি':9,'নয়টা':9,'নয়':9,'দশটি':10,'দশটা':10,'দশ':10,'ষোলোটি':16,'ষোলোটা':16,'ষোলো':16,'পনেরোটি':15,'পনেরোটা':15,'পনেরো':15,'চৌদ্দটি':14,'চৌদ্দটা':14,'চৌদ্দ':14,'তেরোটি':13,'তেরোটা':13,'তেরো':13,'বারোটি':12,'বারোটা':12,'বারো':12,'এগারোটি':11,'এগারোটা':11,'এগারো':11,'अट्ठाईस':28,'सत्ताईस':27,'छब्बीस':26,'पच्चीस':25,'चौबीस':24,'तेईस':23,'बाईस':22,'इक्कीस':21,'बीस':20,'उन्नीस':19,'अट्ठारह':18,'अठारह':18,'सत्रह':17,'सोलह':16,'पंद्रह':15,'चौदह':14,'तेरह':13,'बारह':12,'दो':2,'तीन':3,'चार':4,'पाँच':5,'पांच':5,'छह':6,'सात':7,'आठ':8,'नौ':9,'दस':10,'ग्यारह':11}[m[1]]!;
 const rest=m[2].trim();
 // Mixed count ("দুটি গরিলা আর তিনটি কোয়ালা") belongs to the mixed
 // path — never swallow it as two of the second subject. Round
 // 12: a second distinct subject anywhere in the rest means
 // mixed, even uncounted ("...আর একটি প্যাঙ্গোলিন"); accessories
 // joined by আর name no second subject and stay counted.
 const restSubjects=bnHiSubjectsIn(rest);
 if(restSubjects.size>1)return null;
 if(/(আর|এবং|और)\s+(আটাশটি|আটাশ|সাতাশটি|সাতাশ|আটাশটি|আটাশ|সাতাশটি|সাতাশ|ছাব্বিশটি|ছাব্বিশ|পঁচিশটি|পঁচিশ|চব্বিশটি|চব্বিশ|তেইশটি|তেইশ|বাইশটি|বাইশ|একুশটি|একুশ|কুড়িটি|কুড়ি|ঊনিশটি|ঊনিশ|আঠারোটি|আঠারো|সতেরোটি|সতেরো|দুটি|দুই|তিনটি|তিন|চারটি|চার|পাঁচটি|পাঁচ|ছয়টি|ছয়|সাত|আট|নয়টি|নয়|দশটি|দশ|ষোলোটি|ষোলো|পনেরোটি|পনেরো|চৌদ্দটি|চৌদ্দ|তেরোটি|তেরো|বারোটি|বারো|এগারোটি|এগারো|अट्ठाईस|सत्ताईस|छब्बीस|पच्चीस|चौबीस|तेईस|बाईस|इक्कीस|बीस|उन्नीस|अट्ठारह|अठारह|सत्रह|सोलह|पंद्रह|चौदह|तेरह|बारह|दो|तीन|चार|पाँच|पांच|छह|सात|आठ|नौ|दस|ग्यारह)\s/u.test(rest))return null;
 // Subject may lead ("দুটি গরিলা লাল স্কার্ফ পরা") or follow the
 // colour/pose/accessory words ("দুটি লাল স্কার্ফ পরা গরিলা",
 // round 9). Longest subject word wins (লাল পান্ডা over পান্ডা).
 let subject='',around=rest;
 for(const [word,en] of Object.entries(BN_HI_COUNT_SUBJECTS).sort((a,b)=>b[0].length-a[0].length)){
  const at=bnHiWordAt(rest,word);
  if(at>=0){subject=en;around=(rest.slice(0,at)+' '+rest.slice(at+word.length)).trim();break;}
 }
 if(!subject)return null;
 const d=bnHiDirectionWords(around);
 try{
  const one=planSingleVectorPrompt((d.colour?d.colour+' ':'')+subject+(d.pose?' '+d.pose:'')+d.accessory,detail);
  return composeScene(prompt,Array.from({length:count},()=>one),'side by side',count===3);
 }catch{return null;}
}
/** Mixed BN/HI counted scene (round 10: "দুটি গরিলা আর তিনটি
 * কোয়ালা", "दो गोरिल्ला और तीन कोआला"): each side is a BN/HI
 * counted phrase; flatten every copy into one row like the EN
 * mixed path. */
function planMixedBnHiCountedVectorPrompt(prompt:string):VectorDrawingDirection|null{
 const segments=prompt.split(/\s+(?:আর|এবং|और)\s+|\s*,\s*/u).map(x=>x.trim()).filter(Boolean);
 if(segments.length<2||segments.length>24)return null; // round 32: twenty-four groups
 if(!segments.some(x=>/^(আটাশটি|আটাশ|সাতাশটি|সাতাশ|আটাশটি|আটাশ|সাতাশটি|সাতাশ|ছাব্বিশটি|ছাব্বিশ|পঁচিশটি|পঁচিশ|চব্বিশটি|চব্বিশ|তেইশটি|তেইশ|বাইশটি|বাইশ|একুশটি|একুশ|কুড়িটি|কুড়ি|ঊনিশটি|ঊনিশ|আঠারোটি|আঠারো|সতেরোটি|সতেরো|দুটি|দুই|তিনটি|তিন|চারটি|চার|পাঁচটি|পাঁচ|ছয়টি|ছয়|সাত|আট|নয়টি|নয়|দশটি|দশ|ষোলোটি|ষোলো|পনেরোটি|পনেরো|চৌদ্দটি|চৌদ্দ|তেরোটি|তেরো|বারোটি|বারো|এগারোটি|এগারো|अट्ठाईस|सत्ताईस|छब्बीस|पच्चीस|चौबीस|तेईस|बाईस|इक्कीस|बीस|उन्नीस|अट्ठारह|अठारह|सत्रह|सोलह|पंद्रह|चौदह|तेरह|बारह|दो|तीन|चार|पाँच|पांच|छह|सात|आठ|नौ|दस|ग्यारह)\s/u.test(x)))return null;
 const directions:VectorDrawingDirection[]=[];
 for(const segment of segments){
  const counted=planBnHiCountedVectorPrompt(segment,false);
  if(counted){
   // Unpack the counted scene's copies back into single directions
   // is not possible; instead re-plan the segment's subject once
   // per count word by composing counted scenes side by side is
   // nested — so count copies from its groups and rebuild singles.
   const n=counted.groups?.length??1;
   const single=planBnHiSingle(segment);
   if(!single)return null;
   for(let i=0;i<n;i++)directions.push(single);
  }else{
   const single=planBnHiSingle(segment);
   if(!single)return null;
   directions.push(single);
  }
 }
 if(directions.length<2||directions.length>72)return null; // round 32: twenty-four groups
 try{return composeScene(prompt,directions,'side by side',directions.length<=3);}catch{return null;}
}
/** One BN/HI subject phrase without its count word, planned. */
function planBnHiSingle(segment:string):VectorDrawingDirection|null{
 const rest=segment.replace(/^(আটাশটি|আটাশটা|আটাশ|সাতাশটি|সাতাশটা|সাতাশ|আটাশটি|আটাশটা|আটাশ|সাতাশটি|সাতাশটা|সাতাশ|ছাব্বিশটি|ছাব্বিশটা|ছাব্বিশ|পঁচিশটি|পঁচিশটা|পঁচিশ|চব্বিশটি|চব্বিশটা|চব্বিশ|তেইশটি|তেইশটা|তেইশ|বাইশটি|বাইশটা|বাইশ|একুশটি|একুশটা|একুশ|কুড়িটি|কুড়িটা|কুড়ি|ঊনিশটি|ঊনিশটা|ঊনিশ|আঠারোটি|আঠারোটা|আঠারো|সতেরোটি|সতেরোটা|সতেরো|দুটি|দুইটা|দুই|তিনটি|তিনটা|তিন|চারটি|চারটা|চার|পাঁচটি|পাঁচটা|পাঁচ|ছয়টি|ছয়টা|ছয়|সাতটি|সাতটা|সাত|আটটি|আটটা|আট|নয়টি|নয়টা|নয়|দশটি|দশটা|দশ|ষোলোটি|ষোলোটা|ষোলো|পনেরোটি|পনেরোটা|পনেরো|চৌদ্দটি|চৌদ্দটা|চৌদ্দ|তেরোটি|তেরোটা|তেরো|বারোটি|বারোটা|বারো|এগারোটি|এগারোটা|এগারো|अट्ठाईस|सत्ताईस|छब्बीस|पच्चीस|चौबीस|तेईस|बाईस|इक्कीस|बीस|उन्नीस|अट्ठारह|अठारह|सत्रह|सोलह|पंद्रह|चौदह|तेरह|बारह|दो|तीन|चार|पाँच|पांच|छह|सात|आठ|नौ|दस|ग्यारह)\s+/u,'').trim();
 let subject='',around=rest;
 for(const [word,en] of Object.entries(BN_HI_COUNT_SUBJECTS).sort((a,b)=>b[0].length-a[0].length)){
  const at=bnHiWordAt(rest,word);
  if(at>=0){subject=en;around=(rest.slice(0,at)+' '+rest.slice(at+word.length)).trim();break;}
 }
 if(!subject)return null;
 const d=bnHiDirectionWords(around);
 try{return planSingleVectorPrompt((d.colour?d.colour+' ':'')+subject+(d.pose?' '+d.pose:'')+d.accessory,false);}catch{return null;}
}
/** Mixed counted scene ("two red elephants and three scooters"):
 * flatten every copy into one row instead of nesting counted
 * scenes inside half-slots, which shrank everything to a strip. */
function planMixedCountedVectorPrompt(prompt:string):VectorDrawingDirection|null{
 const segments=prompt.split(/\s+and\s+|\s*,\s*(?:and\s+)?/i).map(x=>x.trim()).filter(Boolean);
 if(segments.length<2||segments.length>24)return null; // round 32: twenty-four groups
 if(!segments.some(x=>/^(?:a\s+)?(twenty-eight|twenty eight|twenty-seven|twenty seven|twenty-six|twenty six|twenty-five|twenty five|twenty-four|twenty four|twenty-three|twenty three|twenty-two|twenty two|twenty-one|twenty one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|pair of)\s+/i.test(x)))return null;
 const directions:VectorDrawingDirection[]=[];
 for(const segment of segments){
  const m=segment.match(/^(?:a\s+)?(twenty-eight|twenty eight|twenty-seven|twenty seven|twenty-six|twenty six|twenty-five|twenty five|twenty-four|twenty four|twenty-three|twenty three|twenty-two|twenty two|twenty-one|twenty one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|pair of)\s+(.+?)\.?$/i);
  const count=m?(m[1].toLowerCase()==='pair of'?2:{'twenty-eight':28,'twenty eight':28,'twenty-seven':27,'twenty seven':27,'twenty-six':26,'twenty six':26,'twenty-five':25,'twenty five':25,'twenty-four':24,'twenty four':24,'twenty-three':23,'twenty three':23,'twenty-two':22,'twenty two':22,'twenty-one':21,'twenty one':21,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20}[m[1].toLowerCase() as 'twenty-eight'|'twenty eight'|'twenty-seven'|'twenty seven'|'twenty-six'|'twenty six'|'twenty-five'|'twenty five'|'twenty-four'|'twenty four'|'twenty-three'|'twenty three'|'twenty-two'|'twenty two'|'twenty-one'|'twenty one'|'two'|'three'|'four'|'five'|'six'|'seven'|'eight'|'nine'|'ten'|'eleven'|'twelve'|'thirteen'|'fourteen'|'fifteen'|'sixteen'|'seventeen'|'eighteen'|'nineteen'|'twenty']):1;
  const rest=(m?m[2]:segment).trim();
  const singular=rest.replace(/\b(\w+?)(ies|(s|x|z|ch|sh)es|s)\b$/i,(_w,stem,suf)=>suf.toLowerCase()==='ies'?stem+'y':stem);
  let one:VectorDrawingDirection|null=null;
  for(const text of [rest,singular]){try{one=planSingleVectorPrompt(text,false);break;}catch{/* singular */}}
  if(!one)return null;
  for(let i=0;i<count;i++)directions.push(one);
 }
 if(directions.length<2||directions.length>72)return null; // round 32: twenty-four groups
 try{return composeScene(prompt,directions,'side by side',directions.length<=3);}catch{return null;}
}
/** One subject from a long-prompt clause: clause first (colour/pose
 * survive), then subject + its accessory/pose words from the clause,
 * then the bare subject. */
function planClauseSubject(clause:string,subject:string,detail=true):VectorDrawingDirection|null{
 // Round 7: accessory/pose belong to the subject they stand next
 // to. A shared sentence ("a gorilla with a red scarf ... a
 // sleeping koala ... a scooter") must not put the scarf and the
 // sleeping pose on every staged subject.
 const at=clause.toLowerCase().indexOf(subject.toLowerCase());
 const near=at>=0?clause.slice(Math.max(0,at-46),at+subject.length+64):clause;
 // Nearest accessory/pose word to THIS subject wins; a word
 // nearer another subject in the clause is not ours.
 // Other brain subjects named in the same clause: an accessory or
 // pose nearer to one of them is theirs, never ours (round 8: the
 // chameleon stole the toucan's glasses across a comma).
 const others=vectorForgeBrainSubjectMatches(clause).filter(h=>h.subject!==subject);
 const nearest=(rx:RegExp,maxDist:number)=>{
  if(at<0)return clause.match(rx);
  let best:RegExpMatchArray|null=null,bestDist=1e9;
  for(const m of clause.matchAll(new RegExp(rx.source,'gi'))){
   // Round 22: "erhu bow playing" — instrument bow, not accessory.
   if(/\bbow\s*$/i.test(m[0])&&/^\s+(playing|moving)\b/i.test(clause.slice(m.index!+m[0].length)))continue;
   const d=m.index!<at?at-(m.index!+m[0].length):m.index!-(at+subject.length);
   const otherDist=Math.min(...others.map(h=>m.index!<h.at?h.at-(m.index!+m[0].length):m.index!-(h.at+h.len)),1e9);
   if(otherDist<d)continue;
   if(d<bestDist){bestDist=d;best=m;}
  }
  return bestDist<=maxDist?best:null;
 };
 const acc=nearest(/\b(?:with\s+)?(?:a\s+)?((?:\w+\s+)?(?:scarves|scarf|bows|bow|glasses|sunglasses|collars|collar|bandanas|bandana|necklaces|necklace))\b/i,42);
 // Round 9: a second accessory in the same clause is worn too
 // ("gorilla with a bow and glasses" staged in a long scene).
 const acc2=acc?nearest(new RegExp('\\b(?:and\\s+)?(?:a\\s+)?((?:\\w+\\s+)?(?:'+
  ['scarves','scarf','bows','bow','glasses','sunglasses','collars','collar','bandanas','bandana','necklaces','necklace']
  .filter(w=>!acc[1].toLowerCase().includes(w.replace(/s$/,''))).join('|')+'))\\b','i'),64):null;
 const acc3=acc2?nearest(new RegExp('\\b(?:and\\s+)?(?:a\\s+)?((?:\\w+\\s+)?(?:'+
  ['scarves','scarf','bows','bow','glasses','sunglasses','collars','collar','bandanas','bandana','necklaces','necklace']
  .filter(w=>!acc![1].toLowerCase().includes(w.replace(/s$/,''))&&!acc2![1].toLowerCase().includes(w.replace(/s$/,''))).join('|')+'))\\b','i'),88):null;
 // Round 12: a fourth accessory in the same clause is worn too.
 const acc4=acc3?nearest(new RegExp('\\b(?:and\\s+)?(?:a\\s+)?((?:\\w+\\s+)?(?:'+
  ['scarves','scarf','bows','bow','glasses','sunglasses','collars','collar','bandanas','bandana','necklaces','necklace']
  .filter(w=>!acc![1].toLowerCase().includes(w.replace(/s$/,''))&&!acc2![1].toLowerCase().includes(w.replace(/s$/,''))&&!acc3![1].toLowerCase().includes(w.replace(/s$/,''))).join('|')+'))\\b','i'),112):null;
 const pose=nearest(/\b(container raised|tail raised|prowling|spoil spraying|crest raised|wand spraying|hook lowering|bass slap|plucking|climbing|ears erect|bachi striking|hand slapping|sniffing|tail curling|ear swivelling|ear swiveling|platform rising|bow playing|mallet striking|boom raised|hose lowering|trunk sniffing|ear listening|brush spinning|basket raised|hammer striking|thumb plucking|neck stretching|stretching its neck|blade lowered|skirt inflating|grain pouring|pouring grain|crank turning|auger raised|bellows pressed|digging deeper|spraying|glowing|tongue flicking|blade angled|bend note|turntable rotating|harvesting|colour changing|jetting|screed lowered|grading|tremolo|spinning|paving|laying asphalt|soaking|hook lowering|strumming|galloping|door glow|pumping|bumping|pronking|glissando|bellows stretched|door open|plants growing|empty bed raised|towing|fish in its pouch|crank turning|crate raised|blade raised|curled into a ball|curled ball|flattening|drifting|playing|breaching|spraying snow|dumping|leaping|probing|pendulum swinging|red light|descending|swinging|lowering|tongue out|quills raised|bin lifting|lifting a bin|kneeling|stitching|ejecting|sleeping|swimming|flying|running|jumping|sitting|chest-beating|digging|climbing|yawning|rotating)\b/i,30);
 const colour=near.toLowerCase().match(new RegExp('\\b(red|blue|green|teal|purple|orange|yellow|pink|black|white|gold|silver|brown|grey|gray|cream|navy|coral|maroon|olive|lavender|mint|peach|turquoise|amber)\\s+(?:\\w+\\s+)?'+subject.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b'));
 const accText=(a:RegExpMatchArray)=>a[1].toLowerCase().replace(/scarves$/,'scarf').replace(/bows$/,'bow').replace(/collars$/,'collar').replace(/bandanas$/,'bandana').replace(/necklaces$/,'necklace');
 let enriched=(colour?colour[1]+' ':'')+subject+(pose?' '+(pose[1].toLowerCase()==='fish in its pouch'?'with a fish in its pouch':pose[1].toLowerCase()==='crank turning'?'with its crank turning':pose[1].toLowerCase()==='red light'?'with red light':pose[1].toLowerCase()):'')+(acc?' with a '+accText(acc):'')+(acc2?' and '+accText(acc2):'')+(acc3?' and '+accText(acc3):'')+(acc4?' and '+accText(acc4):'');
 // Round 9: BN/HI clause — the subject word is Bengali/Hindi, so
 // read its colour/pose/accessory words in that language instead
 // of staging a bare subject ("লাল স্কার্ফ পরা গরিলা" in a long
 // Bengali scene keeps its red scarf).
 if(at<0){
  // Ownership: only the comma segment that names this subject in
  // BN/HI — the gorilla's scarf must not dress the koala (round 9).
  let segment=clause;
  for(const [word,en] of Object.entries(BN_HI_COUNT_SUBJECTS)){
   if(en!==subject)continue;
   const wi=bnHiWordAt(clause,word);
   if(wi<0)continue;
   // Round 10: আর/এবং/और also bound ownership — "ঘুমন্ত কোয়ালা
   // আর লাল স্কার্ফ পরা গরিলা" in ONE sentence must not dress the
   // koala in the scarf or put the gorilla to sleep.
   let conjBefore=Math.max(clause.lastIndexOf(' আর ',wi),clause.lastIndexOf(' এবং ',wi),clause.lastIndexOf(' और ',wi));
   // Round 11: "লাল বো আর নীল চশমা পরা গরিলা" — the আর joins two
   // accessories, not two subjects; only a conjunction whose
   // left side names another subject bounds ownership.
   if(conjBefore>=0){
    const leftStart=Math.max(clause.lastIndexOf(',',conjBefore),clause.lastIndexOf('।',conjBefore))+1;
    const left=clause.slice(leftStart,conjBefore);
    if(!Object.keys(BN_HI_COUNT_SUBJECTS).some(w=>bnHiWordAt(left,w)>=0))conjBefore=-1;
   }
   let segStart=Math.max(clause.lastIndexOf(',',wi),clause.lastIndexOf('।',wi),conjBefore>=0?conjBefore+3:-1)+1;
   // Round 13: accessories named BEFORE the subject across commas
   // ("তিনটি লাল বো, নীল চশমা আর সবুজ স্কার্ফ পরা গরিলা") belong to
   // it — walk left over comma segments naming no other subject.
   while(segStart>1&&clause[segStart-1]===','){
    const prevStart=Math.max(clause.lastIndexOf(',',segStart-2),clause.lastIndexOf('।',segStart-2))+1;
    const prev=clause.slice(prevStart,segStart-1);
    if(Object.entries(BN_HI_COUNT_SUBJECTS).some(([w,en])=>en!==subject&&bnHiWordAt(prev,w)>=0))break;
    segStart=prevStart;
   }
   const conjEnds=[clause.indexOf(' আর ',wi),clause.indexOf(' এবং ',wi),clause.indexOf(' और ',wi)].filter(x=>x>=0);
   const segEnds=[clause.indexOf(',',wi),clause.indexOf('।',wi),...conjEnds].filter(x=>x>=0);
   segment=clause.slice(segStart,segEnds.length?Math.min(...segEnds):clause.length);
   break;
  }
  const d=bnHiDirectionWords(segment);
  enriched=(d.colour?d.colour+' ':'')+subject+(d.pose?' '+d.pose:'')+d.accessory;
 }
 for(const text of [enriched,clause,subject]){
  try{const d=planSingleVectorPrompt(text,detail);compileVectorForgeDirection(d);return d;}catch{/* next */}
 }
 return null;
}
const slotsFor=(relation:string):[Slot,Slot]=>{
 const left={left:65,top:115,right:475,bottom:885},right={left:525,top:115,right:935,bottom:885};
 const top={left:100,top:55,right:900,bottom:475},bottom={left:100,top:525,right:900,bottom:945};
 return relation.includes('right of')?[right,left]:relation==='above'?[top,bottom]:relation==='below'?[bottom,top]:[left,right];
};
/** Scene layout is independent from the object vocabulary. All original paths remain
 * editable, with stable per-object IDs and logical groups; never flatten or simplify.
 * Keep the existing native document budget until the editor supports larger drawings. */
function placeDirection(dir:VectorDrawingDirection,slot:Slot,prefix:string,idPrefix:string,filter?:(name:string)=>boolean,stretch=false){
  const original=compileVectorForgeDirection(dir).graphic,extent=generatedArtworkFootprint(original);
  if(!extent)throw Error('Empty source object.');
  const kept=original.paths.filter(p=>!filter||filter(p.name));
  const sx=stretch?(slot.right-slot.left)/(extent.maxX-extent.minX):Math.min((slot.right-slot.left)/(extent.maxX-extent.minX),(slot.bottom-slot.top)/(extent.maxY-extent.minY));
  const sy=stretch?(slot.bottom-slot.top)/(extent.maxY-extent.minY):sx;
  const s=Math.min(sx,sy);
  const tx=(slot.left+slot.right)/2-sx*(extent.maxX+extent.minX)/2,ty=(slot.top+slot.bottom)/2-sy*(extent.maxY+extent.minY)/2;
  const point=(pair:[number,number]):[number,number]=>[pair[0]*sx+tx,pair[1]*sy+ty];
  const node=(n:VectorNode):VectorNode=>({x:n.x*sx+tx,y:n.y*sy+ty,...(n.in?{in:point(n.in)}:{}),...(n.out?{out:point(n.out)}:{})});
  const paths=kept.map(p=>({...p,pathId:idPrefix+p.pathId!,name:prefix+p.name,nodes:p.nodes.map(node),width:p.width*s,
    ...(p.contours?{contours:p.contours.map(r=>r.map(node))}:{}),
    ...(p.shadow?{shadow:{...p.shadow,blur:p.shadow.blur*s,offsetX:p.shadow.offsetX*s,offsetY:p.shadow.offsetY*s}}:{}),
    ...(p.innerShadow?{innerShadow:{...p.innerShadow,blur:p.innerShadow.blur*s,offsetX:p.innerShadow.offsetX*s,offsetY:p.innerShadow.offsetY*s}}:{}),
    ...(p.glow?{glow:{...p.glow,radius:Math.max(1,p.glow.radius*s)}}:{}),
    ...(p.cornerRadius?{cornerRadius:p.cornerRadius*s}:{}),
    ...(p.paintStack?{paintStack:p.paintStack.map(v=>v.kind==='stroke'?{...v,width:v.width*s}:v.kind==='pattern'?{...v,pattern:{...v.pattern,size:Math.max(12,Math.min(240,v.pattern.size*s))}}:v)}:{})}));
  return {paths,scale:s};
}
function composeScene(prompt:string,directionsIn:VectorDrawingDirection[],relation:string,row=false):VectorDrawingDirection{
 // Round 19: a crowded mixed scene (eleven groups) lightens its
 // copies the same way crowded counted copies do, instead of
 // refusing — naming shapes stay, micro-detail drops first.
 let directions=directionsIn;
 if(directions.length>=8&&directions.reduce((n,d)=>n+d.commands.length,0)>MAX_VECTOR_PATHS){
  for(const tier of [1,2,3,4,5,6,7,8,9,10,11,12,13]){ // round 31: twenty-three mixed groups may need a thirteenth quiet tier
   const light=directionsIn.map(d=>lightenCrowdedDirection(d,tier));
   if(light.reduce((n,d)=>n+d.commands.length,0)<=MAX_VECTOR_PATHS){directions=light;break;}
   directions=light;
  }
 }
 if(directions.reduce((n,d)=>n+d.commands.length,0)>MAX_VECTOR_PATHS)throw Error(`This scene exceeds the current ${MAX_VECTOR_PATHS} editable path limit; no detail was discarded. Generate the objects separately.`);
 const commands:VectorDrawingInstruction[]=[],parts:VectorGenerationContract['parts'][number][]=[],groups:NonNullable<VectorDrawingDirection['groups']>=[];
 directions.forEach((dir,i)=>{
  const cols=row?directions.length:directions.length<=4?2:directions.length<=9?3:4; // round 14: bigger grid copies
  const rows=Math.ceil(directions.length/cols),cw=890/cols,ch=890/rows;
  const slot:Slot=directions.length===2?slotsFor(relation)[i]:({left:55+(i%cols)*cw,top:55+Math.floor(i/cols)*ch,right:55+(i%cols+1)*cw-18,bottom:55+(Math.floor(i/cols)+1)*ch-18});
  const prefix='Object '+(i+1)+': ';
  const {paths,scale:s}=placeDirection(dir,slot,prefix,'obj'+(i+1)+'-');
  commands.push(...paths.map(path=>({kind:'path' as const,path})));
  groups.push({id:'object-'+(i+1),name:dir.title,members:paths.map(p=>p.pathId!)});
  for(const p of dir.requirements?.parts??[])parts.push({...p,name:prefix+p.name,minSpan:Math.min((p.minSpan??18)*s,6),region:slot});
 });
 // Round 19: eleven mixed groups are twenty-two copies, past the
 // document's twenty-group limit — the overflow copies share one
 // group instead of making the whole scene invalid.
 const mergedGroups=groups.length>20?[...groups.slice(0,19),{id:'object-more',name:'More objects',members:groups.slice(19).flatMap(g=>g.members)}]:groups; // round 22: fourteen groups = twenty-six copies share the overflow group
 return {version:1,title:'Vector illustration scene',description:prompt.trim().slice(0,500),commands,groups:mergedGroups,requirements:{parts:parts.slice(0,20)}};
}
/** Staged scene composition (general): a detailed prompt is staged by
 * depth, not laid out as an icon grid. The engine reads each subject's
 * own clause for position hints (upper-left, middle-right, foreground,
 * background, lower third...) and assigns sky/far/mid/foreground depth,
 * z-order and a slot; a staged background fills the frame behind them.
 * No coordinates or scene help are supplied at generation time. */
export type SceneDepth='sky'|'far'|'mid'|'foreground';
const depthOf:Partial<Record<Subject,SceneDepth>>={sun:'sky',cloud:'sky',bird:'sky',airplane:'sky',balloon:'sky',satellite:'sky',rocket:'sky',mountain:'far',volcano:'far',glacier:'far',city:'far',river:'foreground',wave:'foreground',boat:'mid',bridge:'mid',house:'mid',hut:'mid',tree:'mid',farm:'mid',person:'foreground',woman:'foreground',child:'foreground',farmer:'foreground'};
export interface StagedSubject{subject:string;clause:string;hint:string;depth:SceneDepth;slot:Slot;z:number;count?:number}
/** BN/HI subject words in a long prompt, longest word winning
 * overlaps (চিতাবাঘ over চিতা, ফুলকপি never a flower). */
function bnHiSubjectMatches(prompt:string):{subject:string;at:number;len:number}[]{
 const extra:Record<string,string>={'সূর্য':'sun','পাহাড়':'mountain','নদী':'river','মেঘ':'cloud','সমুদ্র':'wave','हाथी':'elephant','सूरज':'sun','पहाड़':'mountain','नदी':'river','बादल':'cloud'};
 const table={...BN_HI_COUNT_SUBJECTS,...extra};
 const hits:{subject:string;at:number;len:number}[]=[];
 for(const [word,subject] of Object.entries(table)){
  const at=bnHiWordAt(prompt,word);
  // সূর্যাস্ত/সূর্যোদয় name the light, not a sun subject (round 9:
  // a giant rayed sun staged itself over the Bengali scene).
  if(word==='সূর্য'&&/^সূর্য(াস্ত|োদয়)/.test(prompt.slice(at)))continue;
  if(at>=0)hits.push({subject,at,len:word.length});
 }
 hits.sort((a,b)=>b.len-a.len||a.at-b.at);
 const kept:typeof hits=[];
 for(const hit of hits){
  if(kept.some(k=>hit.at<k.at+k.len&&k.at<hit.at+hit.len))continue;
  if(kept.some(k=>k.subject===hit.subject))continue;
  kept.push(hit);
 }
 return kept.sort((a,b)=>a.at-b.at);
}
export function extractStagedSubjects(prompt:string):StagedSubject[]{
 const clauses=prompt.split(/[.;\n।]/).map(c=>c.trim()).filter(Boolean);
 const found:{subject:string;at:number;len:number}[]=[];
 for(const [subject,pattern] of Object.entries(synonyms) as [Subject,RegExp][]){
  if(subject==='fish'&&/fish in (its|the) pouch/i.test(prompt))continue;
  const extra=subject==='tree'?/\b(?:pine|evergreen) trees\b/i:undefined;
  const m=prompt.match(pattern)??(extra?prompt.match(extra):null);
  if(m?.index!==undefined)found.push({subject,at:m.index,len:m[0].length});
 }
 // Round 6: brain subjects stage too — a long detailed prompt naming
 // a gorilla/toucan/scooter must compose it, never drop it. Longer
 // span wins overlaps ("police car" over the 105 "car").
 for(const hit of vectorForgeBrainSubjectMatches(prompt))
  found.push({subject:hit.subject,at:hit.at,len:hit.len});
 // Round 9: a long Bengali/Hindi prompt stages too — its subject
 // words map to the same subjects ("গরিলা... কোয়ালা... স্কুটার").
 for(const hit of bnHiSubjectMatches(prompt)) found.push(hit);
 found.sort((a,b)=>b.len-a.len||a.at-b.at);
 const deduped:typeof found=[];
 for(const hit of found){
  if(deduped.some(k=>hit.at<k.at+k.len&&k.at<hit.at+hit.len))continue;
  if(deduped.some(k=>k.subject===hit.subject))continue;
  deduped.push(hit);
 }
 deduped.sort((a,b)=>a.at-b.at);
 const picked=deduped.slice(0,27); // round 32: twenty-seven subjects stage together
 const hintOf=(subject:string,at:number)=>{
  const clause=clauses.find(c=>{const i=prompt.indexOf(c);return at>=i&&at<i+c.length;})??'';
  const local=at-prompt.indexOf(clause);
  const hints=['upper-left','upper-right','middle-left','middle-right','lower third','foreground','background','to the right','to the left','upper','lower','central'];
  let best='',bestDist=1e9;
  for(const h of hints){
   // A hint word belongs to the subject it stands nearest to
   // (round 8: "gorilla ... foreground, a toucan ..., and a
   // chameleon" staged all three foreground in one slot and the
   // chameleon buried the gorilla).
   for(const m of clause.toLowerCase().matchAll(new RegExp(h.replace(/-/g,'\\-'),'g'))){
    const i=m.index!;
    // A hint usually follows its subject ("gorilla stands in the
    // foreground, a toucan..."): distance before a subject counts
    // fourfold, so the next subject cannot steal it across a comma.
    const dist=(subjLocal:number,subjLen:number)=>i>=subjLocal?i-(subjLocal+subjLen):(subjLocal-(i+h.length))*4;
    const d=dist(local,subject.length);
    const clauseStart=prompt.indexOf(clause);
    // Segment ownership first: a hint in the same comma segment as
    // a subject is that subject's ("gorilla stands in the
    // foreground, a toucan..." — the foreground is not the toucan's
    // however close the comma puts it).
    const segStart=Math.max(clause.lastIndexOf(',',i),clause.lastIndexOf(';',i))+1;
    const segEnd0=[clause.indexOf(',',i),clause.indexOf(';',i)].filter(x=>x>=0);
    const segEnd=segEnd0.length?Math.min(...segEnd0):clause.length;
    const inSeg=(o:{at:number})=>o.at-clauseStart>=segStart&&o.at-clauseStart<segEnd;
    const segSubjects=picked.filter(o=>o.at>=clauseStart&&o.at<clauseStart+clause.length&&inSeg(o));
    const otherCloser=segSubjects.length
     ? !segSubjects.some(o=>o.subject===subject)
     : picked.some(o=>o.subject!==subject&&o.at>=clauseStart&&o.at<clauseStart+clause.length&&dist(o.at-clauseStart,o.len)<d);
    if(!otherCloser&&d<bestDist){bestDist=d;best=h;}
   }
  }
  // A position word far from this subject in a long clause belongs
  // to another subject ("In the foreground a gorilla ... a scooter
  // waits below") — do not stage everything foreground on top of
  // each other (round 6 eye check).
  // Round 9: Bengali/Hindi position words own hints the same way.
  const bnHints:[string,string][]=[['সামনে','foreground'],['পেছনে','background'],['দূরে','background'],['ওপরে','upper'],['নিচে','lower'],['ডানে','to the right'],['বাঁয়ে','to the left'],['सामने','foreground'],['पीछे','background'],['ऊपर','upper'],['नीचे','lower']];
  for(const [word,label] of bnHints){
   const i=clause.indexOf(word);
   if(i>=0&&Math.abs(i-local)<=64&&Math.abs(i-local)<bestDist){bestDist=Math.abs(i-local);best=label;}
  }
  return bestDist<=64?best:'';
 };
 const hasForeground=picked.some(({subject,at})=>/foreground/i.test(hintOf(subject,at)));
 // Round 10 subject-aware mid distribution: fixed subjects (house
 // left, tree edge, foreground centre) claim their ground first,
 // then each generic mid subject takes the candidate spot that
 // overlaps the claimed ground least — pelican/scooter/house no
 // longer crowd the same left corner in a four-subject scene.
 const entries=picked.map(({subject,at})=>{
  const clause=clauses.find(c=>{const i=prompt.indexOf(c);return at>=i&&at<i+c.length;})??subject;
  const hint=hintOf(subject,at);
  const brainSky=new Set(['bat','toucan','parrot','peacock','owl','helicopter','kite','puffin','parachute','airship','cable car']);
  const brainWater=new Set(['dolphin','shark','octopus','jellyfish','seahorse','crocodile','narwhal','axolotl','leafy seadragon','cuttlefish','squid','nautilus','mudskipper','hovercraft','jet ski','suction dredger']);
  let depth=depthOf[subject as Subject]??(brainSky.has(subject)?'sky':brainWater.has(subject)?'foreground':'mid');
  if(/foreground/.test(hint)&&depth==='mid')depth='foreground';
  if(/background/.test(hint)&&depth==='mid')depth='far';
  const before=prompt.slice(Math.max(0,at-110),at); // round 13: BN/HI count+accessories precede the subject by more than 40 chars
  const cm=before.match(/\b(twenty-eight|twenty eight|twenty-seven|twenty seven|twenty-six|twenty six|twenty-five|twenty five|twenty-four|twenty four|twenty-three|twenty three|twenty-two|twenty two|twenty-one|twenty one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|pair of)\s+(?:[\w-]+\s+){0,3}?$/i);
  const bnCm=before.match(/(আটাশটি|আটাশ|সাতাশটি|সাতাশ|আটাশটি|আটাশ|সাতাশটি|সাতাশ|ছাব্বিশটি|ছাব্বিশ|পঁচিশটি|পঁচিশ|চব্বিশটি|চব্বিশ|তেইশটি|তেইশ|বাইশটি|বাইশ|একুশটি|একুশ|কুড়িটি|কুড়ি|ঊনিশটি|ঊনিশ|আঠারোটি|আঠারো|সতেরোটি|সতেরো|দুটি|দুই|তিনটি|তিন|চারটি|চার|পাঁচটি|পাঁচ|ছয়টি|ছয়|সাত|আট|নয়টি|নয়|দশটি|দশ|ষোলোটি|ষোলো|পনেরোটি|পনেরো|চৌদ্দটি|চৌদ্দ|তেরোটি|তেরো|বারোটি|বারো|এগারোটি|এগারো|अट्ठाईस|सत्ताईस|छब्बीस|पच्चीस|चौबीस|तेईस|बाईस|इक्कीस|बीस|उन्नीस|अट्ठारह|अठारह|सत्रह|सोलह|पंद्रह|चौदह|तेरह|बारह|दो|तीन|चार|पाँच|पांच|छह|सात|आठ|नौ|दस|ग्यारह)(?:\s+\S+){0,9}?\s*$/u); // round 13: count + three coloured accessories stand before the subject
  const count=cm?(cm[1].toLowerCase()==='pair of'?2:{'twenty-eight':28,'twenty eight':28,'twenty-seven':27,'twenty seven':27,'twenty-six':26,'twenty six':26,'twenty-five':25,'twenty five':25,'twenty-four':24,'twenty four':24,'twenty-three':23,'twenty three':23,'twenty-two':22,'twenty two':22,'twenty-one':21,'twenty one':21,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20}[cm[1].toLowerCase() as 'twenty-eight'|'twenty eight'|'twenty-seven'|'twenty seven'|'twenty-six'|'twenty six'|'twenty-five'|'twenty five'|'twenty-four'|'twenty four'|'twenty-three'|'twenty three'|'twenty-two'|'twenty two'|'twenty-one'|'twenty one'|'two'|'three'|'four'|'five'|'six'|'seven'|'eight'|'nine'|'ten'|'eleven'|'twelve'|'thirteen'|'fourteen'|'fifteen'|'sixteen'|'seventeen'|'eighteen'|'nineteen'|'twenty'])
   :bnCm?({'আটাশটি':28,'আটাশটা':28,'আটাশ':28,'সাতাশটি':27,'সাতাশটা':27,'সাতাশ':27,'ছাব্বিশটি':26,'ছাব্বিশটা':26,'ছাব্বিশ':26,'পঁচিশটি':25,'পঁচিশটা':25,'পঁচিশ':25,'চব্বিশটি':24,'চব্বিশটা':24,'চব্বিশ':24,'তেইশটি':23,'তেইশটা':23,'তেইশ':23,'বাইশটি':22,'বাইশটা':22,'বাইশ':22,'একুশটি':21,'একুশটা':21,'একুশ':21,'কুড়িটি':20,'কুড়িটা':20,'কুড়ি':20,'ঊনিশটি':19,'ঊনিশটা':19,'ঊনিশ':19,'আঠারোটি':18,'আঠারোটা':18,'আঠারো':18,'সতেরোটি':17,'সতেরোটা':17,'সতেরো':17,'দুটি':2,'দুই':2,'তিনটি':3,'তিন':3,'চারটি':4,'চার':4,'পাঁচটি':5,'পাঁচ':5,'ছয়টি':6,'ছয়':6,'সাত':7,'আট':8,'নয়টি':9,'নয়':9,'দশটি':10,'দশ':10,'ষোলোটি':16,'ষোলো':16,'পনেরোটি':15,'পনেরো':15,'চৌদ্দটি':14,'চৌদ্দ':14,'তেরোটি':13,'তেরো':13,'বারোটি':12,'বারো':12,'এগারোটি':11,'এগারো':11,'अट्ठाईस':28,'सत्ताईस':27,'छब्बीस':26,'पच्चीस':25,'चौबीस':24,'तेईस':23,'बाईस':22,'इक्कीस':21,'बीस':20,'उन्नीस':19,'अट्ठारह':18,'अठारह':18,'सत्रह':17,'सोलह':16,'पंद्रह':15,'चौदह':14,'तेरह':13,'बारह':12,'दो':2,'तीन':3,'चार':4,'पाँच':5,'पांच':5,'छह':6,'सात':7,'आठ':8,'नौ':9,'दस':10,'ग्यारह':11}[bnCm[1]]??1):1;
  return {subject,clause,hint,depth,count};
 });
 const fixed=(e:{subject:string;depth:SceneDepth})=>e.depth!=='mid'||['house','hut','farm','tree','bridge','river','wave'].includes(e.subject);
 const claimed:Slot[]=[];
 let midIndex=0;
 const overlap=(a:Slot,b:Slot)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))
  *Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
 const candidatesAll:Slot[]=picked.length>=26
  // Round 31 twenty-six subjects: rows of six, five, five,
  // five, five — row overlap ~20/170, every subject keeps
  // its own ground.
  ?[0,1,2,3,4,5].map(i=>({left:8+i*164,top:84,right:164+i*164,bottom:254}))
   .concat([0,1,2,3,4].flatMap(r=>[0,1,2,3,4].map(i=>({left:6+i*198,top:234+r*150,right:198+i*198,bottom:404+r*150}))))
  :picked.length>=25
  // Round 30 twenty-five subjects: five rows of five,
  // row overlap ~30/186 — every subject keeps its ground.
  ?[0,1,2,3,4].flatMap(r=>[0,1,2,3,4].map(i=>({left:6+i*198,top:100+r*156,right:198+i*198,bottom:286+r*156})))
  :picked.length>=24
  // Round 29 twenty-four subjects: four rows of six,
  // row overlap ~30/210 — every subject keeps its ground.
  ?[0,1,2,3,4,5].map(i=>({left:8+i*164,top:120,right:164+i*164,bottom:330}))
   .concat([0,1,2,3,4,5].map(i=>({left:8+i*164,top:300,right:164+i*164,bottom:510})))
   .concat([0,1,2,3,4,5].map(i=>({left:8+i*164,top:480,right:164+i*164,bottom:690})))
   .concat([0,1,2,3,4,5].map(i=>({left:8+i*164,top:660,right:164+i*164,bottom:868})))
  :picked.length>=23
  // Round 28 twenty-three subjects: rows of six, six, six,
  // five, row overlap ~30/210 — every subject keeps its ground.
  ?[0,1,2,3,4,5].map(i=>({left:8+i*164,top:120,right:164+i*164,bottom:330}))
   .concat([0,1,2,3,4,5].map(i=>({left:8+i*164,top:300,right:164+i*164,bottom:510})))
   .concat([0,1,2,3,4,5].map(i=>({left:8+i*164,top:480,right:164+i*164,bottom:690})))
   .concat([0,1,2,3,4].map(i=>({left:6+i*198,top:660,right:198+i*198,bottom:868})))
  :picked.length>=22
  // Round 27 twenty-two subjects: rows of six, six, five, five,
  // row overlap ~30/210 — every subject keeps its own ground line.
  ?[0,1,2,3,4,5].map(i=>({left:8+i*164,top:120,right:164+i*164,bottom:330}))
   .concat([0,1,2,3,4,5].map(i=>({left:8+i*164,top:300,right:164+i*164,bottom:510})))
   .concat([0,1,2,3,4].map(i=>({left:6+i*198,top:480,right:198+i*198,bottom:690})))
   .concat([0,1,2,3,4].map(i=>({left:6+i*198,top:660,right:198+i*198,bottom:868})))
  :picked.length>=21
  // Round 26 twenty-one subjects: rows of six, five, five, five,
  // row overlap ~30/210 — every subject keeps its own ground line.
  ?[0,1,2,3,4,5].map(i=>({left:8+i*164,top:120,right:164+i*164,bottom:330}))
   .concat([0,1,2,3,4].map(i=>({left:6+i*198,top:300,right:198+i*198,bottom:510})))
   .concat([0,1,2,3,4].map(i=>({left:6+i*198,top:480,right:198+i*198,bottom:690})))
   .concat([0,1,2,3,4].map(i=>({left:6+i*198,top:660,right:198+i*198,bottom:868})))
  :picked.length>=20
  // Round 25 twenty subjects: four rows of five, row overlap
  // ~30/210 — every subject keeps its own ground line.
  ?[0,1,2,3,4].map(i=>({left:6+i*198,top:120,right:198+i*198,bottom:330}))
   .concat([0,1,2,3,4].map(i=>({left:6+i*198,top:300,right:198+i*198,bottom:510})))
   .concat([0,1,2,3,4].map(i=>({left:6+i*198,top:480,right:198+i*198,bottom:690})))
   .concat([0,1,2,3,4].map(i=>({left:6+i*198,top:660,right:198+i*198,bottom:868})))
  :picked.length>=19
  // Round 24 nineteen subjects: rows of five, five, five, four;
  // row overlap ~30/210, front row wider.
  ?[0,1,2,3,4].map(i=>({left:6+i*198,top:130,right:198+i*198,bottom:340}))
   .concat([0,1,2,3,4].map(i=>({left:6+i*198,top:310,right:198+i*198,bottom:520})))
   .concat([0,1,2,3,4].map(i=>({left:6+i*198,top:490,right:198+i*198,bottom:700})))
   .concat([0,1,2,3].map(i=>({left:8+i*248,top:670,right:248+i*248,bottom:868})))
  :picked.length>=18
  // Round 23 eighteen subjects: three rows of six, row overlap
  // ~30/240 — every subject keeps its own ground line.
  ?[0,1,2,3,4,5].map(i=>({left:8+i*164,top:150,right:164+i*164,bottom:390}))
   .concat([0,1,2,3,4,5].map(i=>({left:8+i*164,top:360,right:164+i*164,bottom:600})))
   .concat([0,1,2,3,4,5].map(i=>({left:8+i*164,top:570,right:164+i*164,bottom:868})))
  :picked.length>=17
  // Round 22 seventeen subjects: five narrow across the top,
  // then three rows of four; row overlap ~50/210.
  ?[{left:20,top:150,right:200,bottom:360},{left:210,top:150,right:390,bottom:360},{left:400,top:150,right:580,bottom:360},{left:590,top:150,right:780,bottom:360},{left:790,top:150,right:980,bottom:360},
    {left:8,top:310,right:248,bottom:520},{left:256,top:310,right:496,bottom:520},{left:504,top:310,right:744,bottom:520},{left:752,top:310,right:992,bottom:520},
    {left:8,top:470,right:248,bottom:680},{left:256,top:470,right:496,bottom:680},{left:504,top:470,right:744,bottom:680},{left:752,top:470,right:992,bottom:680},
    {left:8,top:630,right:248,bottom:868},{left:256,top:630,right:496,bottom:868},{left:504,top:630,right:744,bottom:868},{left:752,top:630,right:992,bottom:868}]
  :picked.length>=16
  // Round 21 sixteen subjects: four even rows of four, wider
  // slots than fifteen's five-across, row overlap ~0.25.
  ?[{left:8,top:176,right:248,bottom:396},{left:256,top:176,right:496,bottom:396},{left:504,top:176,right:744,bottom:396},{left:752,top:176,right:992,bottom:396},
    {left:8,top:344,right:248,bottom:556},{left:256,top:344,right:496,bottom:556},{left:504,top:344,right:744,bottom:556},{left:752,top:344,right:992,bottom:556},
    {left:8,top:504,right:248,bottom:708},{left:256,top:504,right:496,bottom:708},{left:504,top:504,right:744,bottom:708},{left:752,top:504,right:992,bottom:708},
    {left:8,top:660,right:248,bottom:868},{left:256,top:660,right:496,bottom:868},{left:504,top:660,right:744,bottom:868},{left:752,top:660,right:992,bottom:868}]
  :picked.length>=15
  // Round 21 fifteen subjects: three rows of five, back row
  // lifted and mid row lowered so the back row is no longer
  // cramped under the mid row (overlap ~0.51 -> ~0.30).
  ?[{left:6,top:246,right:198,bottom:500},{left:204,top:246,right:396,bottom:500},{left:402,top:246,right:594,bottom:500},{left:600,top:246,right:792,bottom:500},{left:798,top:246,right:990,bottom:500},
    {left:6,top:430,right:198,bottom:662},{left:204,top:430,right:396,bottom:662},{left:402,top:430,right:594,bottom:662},{left:600,top:430,right:792,bottom:662},{left:798,top:430,right:990,bottom:662},
    {left:6,top:640,right:198,bottom:868},{left:204,top:640,right:396,bottom:868},{left:402,top:640,right:594,bottom:868},{left:600,top:640,right:792,bottom:868},{left:798,top:640,right:990,bottom:868}]
  :picked.length>=14
  // Round 19 fourteen subjects: back 5, mid 5 narrow, front 4.
  ?[{left:6,top:282,right:198,bottom:520},{left:204,top:282,right:396,bottom:520},{left:402,top:282,right:594,bottom:520},{left:600,top:282,right:792,bottom:520},{left:798,top:282,right:990,bottom:520},
    {left:6,top:406,right:198,bottom:656},{left:204,top:406,right:396,bottom:656},{left:402,top:406,right:594,bottom:656},{left:600,top:406,right:792,bottom:656},{left:798,top:406,right:990,bottom:656},
    {left:8,top:632,right:248,bottom:868},{left:256,top:632,right:496,bottom:868},{left:504,top:632,right:744,bottom:868},{left:752,top:632,right:992,bottom:868}]
  :picked.length>=13
  // Round 18 thirteen subjects: back 5 narrow, mid 4, front 4.
  ?[{left:6,top:286,right:198,bottom:528},{left:204,top:286,right:396,bottom:528},{left:402,top:286,right:594,bottom:528},{left:600,top:286,right:792,bottom:528},{left:798,top:286,right:990,bottom:528},
    {left:8,top:414,right:248,bottom:672},{left:256,top:414,right:496,bottom:672},{left:504,top:414,right:744,bottom:672},{left:752,top:414,right:992,bottom:672},
    {left:8,top:640,right:248,bottom:868},{left:256,top:640,right:496,bottom:868},{left:504,top:640,right:744,bottom:868},{left:752,top:640,right:992,bottom:868}]
  :picked.length>=12
  // Round 17 twelve subjects: back 4, mid 4, front 4 — three
  // clean rows of four, each row's ground line its own.
  ?[{left:8,top:292,right:248,bottom:540},{left:256,top:292,right:496,bottom:540},{left:504,top:292,right:744,bottom:540},{left:752,top:292,right:992,bottom:540},
    {left:8,top:420,right:248,bottom:680},{left:256,top:420,right:496,bottom:680},{left:504,top:420,right:744,bottom:680},{left:752,top:420,right:992,bottom:680},
    {left:8,top:640,right:248,bottom:868},{left:256,top:640,right:496,bottom:868},{left:504,top:640,right:744,bottom:868},{left:752,top:640,right:992,bottom:868}]
  :picked.length>=11
  // Round 16 eleven subjects: back 4, mid 4 riding higher
  // (bottom 688), front 3 wide — vehicles claim first (below)
  // so a mid-row scooter is never buried by the front row.
  ?[{left:8,top:300,right:248,bottom:566},{left:256,top:292,right:496,bottom:558},{left:504,top:292,right:744,bottom:558},{left:752,top:300,right:992,bottom:566},
    {left:8,top:438,right:248,bottom:688},{left:256,top:438,right:496,bottom:688},{left:504,top:438,right:744,bottom:688},{left:752,top:438,right:992,bottom:688},
    {left:12,top:660,right:332,bottom:868},{left:340,top:660,right:660,bottom:868},{left:668,top:660,right:988,bottom:868}]
  :picked.length>=10
  // Round 16 ten subjects: back 3, mid 4 higher (bottom 688),
  // front 3 wide starting lower (top 660) — round 15's mid
  // scooter was partly covered by the front row.
  ?[{left:12,top:300,right:322,bottom:566},{left:344,top:292,right:654,bottom:558},{left:676,top:300,right:986,bottom:566},
    {left:8,top:438,right:248,bottom:688},{left:256,top:438,right:496,bottom:688},{left:504,top:438,right:744,bottom:688},{left:752,top:438,right:992,bottom:688},
    {left:12,top:660,right:332,bottom:868},{left:340,top:660,right:660,bottom:868},{left:668,top:660,right:988,bottom:868}]
  :picked.length>=9
  // Round 16 nine subjects: clean 3-3-3, mid row higher
  // (bottom 688), front row lower (top 660) and wide.
  ?[{left:12,top:300,right:322,bottom:566},{left:344,top:292,right:654,bottom:558},{left:676,top:300,right:986,bottom:566},
    {left:36,top:438,right:356,bottom:688},{left:368,top:430,right:640,bottom:680},{left:652,top:438,right:972,bottom:688},
    {left:12,top:660,right:332,bottom:868},{left:340,top:660,right:660,bottom:868},{left:668,top:660,right:988,bottom:868}]
  :picked.length>=7
  // Round 13 three-row ground band: big subjects claim the back
  // row (bottom ~600), the middle row sits at ~735, small
  // subjects are guaranteed the front row (bottom ~862) drawn
  // last — seven/eight subjects (pangolin + watermill) no longer
  // pile into one band.
  ?[{left:12,top:330,right:322,bottom:600},{left:344,top:318,right:654,bottom:588},{left:676,top:330,right:986,bottom:600},
    {left:96,top:492,right:382,bottom:738},{left:612,top:492,right:898,bottom:738},{left:356,top:478,right:640,bottom:724},
    {left:8,top:622,right:252,bottom:862},{left:256,top:622,right:500,bottom:862},{left:504,top:622,right:748,bottom:862},{left:752,top:622,right:992,bottom:862},
    {left:352,top:620,right:648,bottom:870},{left:180,top:560,right:452,bottom:800},{left:548,top:560,right:820,bottom:800}]
  :picked.length>=6
  // Round 11: six-plus subjects need a spread grid, not the
  // five-spot candidate list (pangolin merged into the reindeer).
  // Round 12 two-row ground band: a back row (bottom ~620) and a
  // front row (bottom 845) with a centre-front spot, so six/seven
  // subjects stand in two readable rows instead of one pile.
  ?[{left:16,top:360,right:316,bottom:620},{left:668,top:360,right:968,bottom:620},{left:342,top:300,right:642,bottom:580},{left:96,top:140,right:340,bottom:390},{left:660,top:140,right:904,bottom:390},{left:16,top:585,right:300,bottom:845},{left:700,top:585,right:984,bottom:845},{left:368,top:110,right:632,bottom:350},{left:356,top:600,right:644,bottom:860},{left:180,top:470,right:440,bottom:730},{left:560,top:470,right:820,bottom:730}]
  :hasForeground
  ?[{left:16,top:400,right:336,bottom:770},{left:664,top:400,right:984,bottom:770},{left:368,top:300,right:632,bottom:548},{left:96,top:252,right:340,bottom:472},{left:660,top:252,right:904,bottom:472},{left:36,top:560,right:300,bottom:830},{left:700,top:560,right:964,bottom:830}]
  :[{left:36,top:380,right:452,bottom:800},{left:548,top:380,right:964,bottom:800},{left:330,top:318,right:670,bottom:592},{left:96,top:252,right:340,bottom:472},{left:660,top:252,right:904,bottom:472},{left:36,top:560,right:300,bottom:830},{left:700,top:560,right:964,bottom:830},{left:372,top:168,right:628,bottom:404},{left:120,top:120,right:380,bottom:360},{left:620,top:120,right:880,bottom:360}];
 // Round 15: nine/ten subjects use exactly their row slots.
 const candidates=candidatesAll;
 // Fixed slots claim first regardless of prompt order.
 const slots=new Map<number,Slot>();
 entries.forEach((e,i)=>{if(fixed(e)){const slot=stagedSlot(e.subject,e.depth,e.hint,midIndex,hasForeground);slots.set(i,slot);claimed.push(slot);}});
 // Round 11: the claimed slot is the FINAL slot (grown + ground-
 // anchored), so the next subject dodges the real footprint.
 const finalSlot=(e:{subject:string;depth:SceneDepth;count?:number},slotIn:Slot):Slot=>{
  let slot=slotIn;
  // Round 14: a counted subject claims a WIDER slot (copies were
  // tiny beside single subjects in BN/HI long scenes) — width
  // grows with the count, height a step, clamped to the frame.
  if(e.count&&e.count>1&&e.depth==='mid'){
   const cx0=(slot.left+slot.right)/2,w0=(slot.right-slot.left)*Math.min(1.65,0.8+e.count*0.3),h0=(slot.bottom-slot.top)*1.18;
   const left0=Math.max(8,Math.min(992-w0,cx0-w0/2));
   slot={left:left0,top:Math.max(36,slot.bottom-h0),right:left0+w0,bottom:slot.bottom};
  }
  const big:Record<string,number>={'ferris wheel':1.92,carousel:1.5,igloo:1.34,'tow truck':1.28,bulldozer:1.52,'grandfather clock':1.3,'crane truck':1.3,'garbage truck':1.26,excavator:1.3,'cement mixer':1.26,'fire truck':1.26,bus:1.22,watermill:1.34,'road roller':1.3,snowplow:1.3,'cable car':1.24,'dutch windmill':1.36,'dump truck':1.28,greenhouse:1.3,harp:1.18,accordion:1.14,'concrete pump':1.3,'bumper car':1.16,teepee:1.24,'asphalt paver':1.3,'go-kart':1.14,yurt:1.3,'motor grader':1.3,snowmobile:1.14,roundhouse:1.3,'combine harvester':1.3,'water tower':1.36,'jet ski':1.14,'snow groomer':1.3,hovercraft:1.26,'grain silo':1.36,okapi:1.16,'road sweeper':1.28,'cherry picker':1.32,tapir:1.14,'water truck':1.28,'scissor lift':1.3,binturong:1.14,serval:1.16,fossa:1.14,caracal:1.16,'vacuum truck':1.28,telehandler:1.3,shamisen:1.24,cajon:1.24,civet:1.14,margay:1.16,'hydro excavator':1.3,'rough-terrain crane':1.32,koto:1.24,djembe:1.24,
   // Round 12: small subjects grow a step in crowded scenes so
   // they are not buried by the big neighbours (saxophone/pangolin
   // were partly covered in the round-11 six-subject scene).
   ...(entries.length>=6?{saxophone:1.36,pangolin:1.32,violin:1.34,kiwi:1.28,meerkat:1.24,axolotl:1.28,alpaca:1.2,banjo:1.3,quokka:1.24,capybara:1.16,mandolin:1.3,wombat:1.18,ukulele:1.3,aardvark:1.16,cuttlefish:1.2,harmonica:1.3,numbat:1.2,squid:1.2,echidna:1.2,nautilus:1.2,concertina:1.24,mudskipper:1.24,'hurdy-gurdy':1.24,dulcimer:1.24,kalimba:1.24,'fennec fox':1.2,erhu:1.24,steelpan:1.24}:{})};
  const grow=big[e.subject]?(entries.length>=15?1:entries.length>=14?1+(big[e.subject]!-1)*0.02:entries.length>=13?1+(big[e.subject]!-1)*0.04:entries.length>=12?1+(big[e.subject]!-1)*0.08:entries.length>=11?1+(big[e.subject]!-1)*0.12:entries.length>=10?1+(big[e.subject]!-1)*0.2:entries.length>=9?1+(big[e.subject]!-1)*0.3:entries.length>6?1+(big[e.subject]!-1)*0.75:big[e.subject]):undefined; // round 15: ten subjects grow least, overlap least
  if(grow&&e.depth==='mid'){
   const cx=(slot.left+slot.right)/2,w=(slot.right-slot.left)*grow,h=(slot.bottom-slot.top)*grow;
   const left=Math.max(8,Math.min(992-w,cx-w/2));
   slot={left,top:Math.max(36,slot.bottom-h),right:left+w,bottom:slot.bottom};
  }
  // Round 18: in nine-plus scenes the tall alpaca shrinks a step
  // (bottom-anchored) so its legs stop touching the scooter in
  // the mid row below it.
  // Round 19: in thirteen-plus scenes harmonica/echidna shrink a
  // step (bottom-anchored) so the pair stops touching neighbours.
  if((e.subject==='harmonica'||e.subject==='echidna')&&entries.length>=13&&entries.length<15&&e.depth==='mid'){
   const cxH=(slot.left+slot.right)/2,wH=(slot.right-slot.left)*0.8,hH=(slot.bottom-slot.top)*0.84;
   slot={left:cxH-wH/2,top:slot.bottom-hH,right:cxH+wH/2,bottom:slot.bottom};
  }
  if(e.subject==='alpaca'&&entries.length>=9&&entries.length<15&&e.depth==='mid'){
   const cxA=(slot.left+slot.right)/2,wA=(slot.right-slot.left)*0.8,hA=(slot.bottom-slot.top)*0.84;
   slot={left:cxA-wA/2,top:slot.bottom-hA,right:cxA+wA/2,bottom:slot.bottom};
  }
  // Round 20: in twelve-plus scenes slot sizes normalise toward
  // one band (width <=224, height <=252, bottom-anchored) so no
  // subject towers over or shrinks beside its neighbours.
  if(entries.length>=12&&e.depth==='mid'){
   const wN=Math.min(slot.right-slot.left,224),hN=Math.min(slot.bottom-slot.top,252);
   const cxN=(slot.left+slot.right)/2;
   slot={left:Math.max(8,Math.min(992-wN,cxN-wN/2)),top:slot.bottom-hN,right:Math.max(8,Math.min(992-wN,cxN-wN/2))+wN,bottom:slot.bottom};
  }
  // Round 20: twelve-plus rows keep their own ground line — anchoring the mid row to 800 buried the front row.
  const groundSubjects=new Set(['scooter','bulldozer','ferris wheel','road roller','watermill','wheelbarrow','grandfather clock','tractor','bus','truck','ambulance','forklift','excavator','garbage truck','crane truck','cement mixer','fire truck','police car','ice cream van','hot dog cart','bicycle','snowplow','dutch windmill','violin','saxophone','dump truck','greenhouse','harp','accordion','tow truck','carousel','igloo','banjo','concrete pump','bumper car','teepee','mandolin','asphalt paver','go-kart','yurt','ukulele','motor grader','snowmobile','roundhouse','harmonica','combine harvester','jet ski','concertina','water tower','snow groomer','hovercraft','grain silo','hurdy-gurdy','mudskipper','okapi','road sweeper','cherry picker','dulcimer','kalimba','tapir','fennec fox','water truck','scissor lift','binturong','serval','erhu','steelpan','fossa','caracal','vacuum truck','telehandler','shamisen','cajon','hydro excavator','rough-terrain crane','koto','djembe']);
  if(groundSubjects.has(e.subject)&&e.depth==='mid'&&entries.length<12&&slot.bottom<742&&!(entries.length>=7&&slot.bottom<=620&&e.subject!=='ferris wheel')&&!(entries.length>=9&&slot.bottom>=660)){ // round 15: nine/ten mid row bottom is its ground line // round 13: in 7+ scenes a back-row slot's bottom IS its ground line — anchoring watermill/scooter to 800 buried the pangolin front row
   const dy=800-slot.bottom;
   slot={...slot,top:slot.top+dy,bottom:800};
  }
  return slot;
 };
 // Round 11: big subjects claim their ground first, small
 // subjects fill the gaps (ferris/bulldozer were squeezed last).
 const bigFirst=['gorilla','rhinoceros','hippo','buffalo','moose','elephant','roundhouse','water tower','grain silo','combine harvester','snow groomer','hovercraft','motor grader','ferris wheel','carousel','igloo','concrete pump','teepee','yurt','tow truck','bulldozer','watermill','dutch windmill','greenhouse','road roller','crane truck','excavator','garbage truck','dump truck','cement mixer','fire truck','bus','snowplow','asphalt paver','grandfather clock','harp','scooter','truck','tractor','bicycle','go-kart','bumper car','snowmobile','jet ski','okapi','road sweeper','cherry picker','tapir','water truck','scissor lift','binturong','serval','vacuum truck','telehandler','fossa','caracal','civet','margay','hydro excavator','rough-terrain crane']; // round 16: vehicles claim their row before small subjects fill the front
 const smallFirst=['pangolin','violin','saxophone','kiwi','meerkat','hedgehog','mouse','squirrel','axolotl','accordion','banjo','quokka','mandolin','wombat','ukulele','aardvark','cuttlefish','harmonica','numbat','squid','echidna','nautilus','concertina','mudskipper','hurdy-gurdy','dulcimer','kalimba','fennec fox','erhu','steelpan','shamisen','cajon','koto','djembe'];
 // Round 17: big-animal claim priority only in nine-plus scenes
 // (in eight it pushed the watermill into the alpaca, overlap .587).
 const claimRank=(subject:string)=>picked.length<9&&['gorilla','rhinoceros','hippo','buffalo','moose','elephant'].includes(subject)?99
  :bigFirst.indexOf(subject)>=0?bigFirst.indexOf(subject)
  :smallFirst.indexOf(subject)>=0&&picked.length>=6?50+smallFirst.indexOf(subject):99;
 const claimOrder=entries.map((e,i)=>i).sort((a,b)=>claimRank(entries[a]!.subject)-claimRank(entries[b]!.subject));
 for(const i of claimOrder){const e=entries[i]!;
  if(slots.has(i))continue;
  let best=candidates[0]!,bestScore=Infinity;
  candidates.forEach((cand,ci)=>{
   // Round 11: upper slots are for sky/branch subjects only — a
   // moose/reindeer must not float in the sky to dodge overlap.
   const skyish=['koala','bat','toucan','parrot','peacock','owl','puffin','parachute','airship','helicopter','kite','bird','eagle','butterfly','cable car'].includes(e.subject);
   const skyPenalty=!skyish&&picked.length<12&&cand.bottom<520?350000:0; // round 21: crowded rows are designed ground, back row is not sky
   const fin=finalSlot(e,cand);
   // Round 12: small subjects prefer the FRONT row (drawn last,
   // never covered); big subjects prefer the back row.
   const smallish=['saxophone','pangolin','violin','kiwi','meerkat','hedgehog','mouse','squirrel','axolotl','accordion','banjo','quokka','capybara','mandolin','wombat','ukulele','aardvark','cuttlefish','harmonica','numbat','echidna','concertina','mudskipper','hurdy-gurdy','dulcimer','kalimba','fennec fox','erhu','steelpan','shamisen','cajon','koto','djembe'].includes(e.subject);
   // Round 16: vehicles claim the MID row in nine-plus scenes —
   // a front-row gorilla must never bury the scooter again.
   const vehicle=['scooter','bus','truck','tractor','bicycle','go-kart','bumper car','ambulance','police car','snowmobile','jet ski','snow groomer','hovercraft','road sweeper','cherry picker','water truck','scissor lift'].includes(e.subject);
   // Round 17: big animals forced to the BACK row in nine-plus
   // scenes — a front/mid gorilla must never bury the scooter.
   const bigAnimal=['gorilla','rhinoceros','hippo','buffalo','moose','elephant','bear','lion'].includes(e.subject);
   const rowPenalty=picked.length>=9&&bigAnimal?Math.abs(fin.bottom-562)*1600
    :picked.length>=9&&vehicle?Math.abs(fin.bottom-688)*1400
    :picked.length>=7?(smallish?Math.max(0,862-fin.bottom)*1100:Math.max(0,fin.bottom-738)*420):picked.length>=6?(smallish?Math.max(0,845-fin.bottom)*260:Math.max(0,fin.bottom-700)*160):0;
   const ovW=picked.length>=9?5:picked.length>=7?3:1; // round 14: nine subjects dodge hardest
   const score=ovW*claimed.reduce((n,slot)=>n+overlap(fin,slot),0)+2*ovW*Math.max(0,...claimed.map(slot=>overlap(fin,slot)))+ci*(picked.length>=6?220:900)+skyPenalty+rowPenalty;
   if(score<bestScore){bestScore=score;best=cand;}
  });
  const fin=finalSlot(e,best);slots.set(i,fin);claimed.push(fin);
 }
 return entries.map((e,i)=>{
  if(e.depth==='mid')midIndex++;
  // Round 12: z follows the ground line — front-row subjects
  // (lower slot bottom) and small subjects draw LAST in the mid
  // band, so a saxophone/pangolin is never covered by a big
  // neighbour standing behind it.
  const slot0=slots.get(i)!;
  const smallBonus=['saxophone','pangolin','violin','kiwi','meerkat','hedgehog','mouse','squirrel','axolotl','accordion','banjo','quokka','mandolin','wombat','ukulele','aardvark','cuttlefish','harmonica','numbat','squid','echidna','nautilus','concertina','mudskipper','hurdy-gurdy','dulcimer','kalimba','fennec fox','erhu','steelpan','shamisen','cajon','koto','djembe'].includes(e.subject)?6:0;
  const z={sky:10,far:20,mid:30,foreground:40}[e.depth]+(e.depth==='mid'?Math.round(slot0.bottom/60)+smallBonus:midIndex);
  const slot=slots.get(i)!;
  return {subject:e.subject,clause:e.clause,hint:e.hint,depth:e.depth,slot,z,...(e.count>1?{count:e.count}:{})};
 });
}
function stagedSlot(subject:string,depth:SceneDepth,hint:string,midIndex:number,hasForeground=false):Slot{
 const left=/left/.test(hint),right=/right/.test(hint);
 if(depth==='sky'){
  if(subject==='sun')return left?{left:40,top:30,right:600,bottom:590}:right?{left:560,top:80,right:940,bottom:460}:{left:310,top:70,right:690,bottom:450};
  return right?{left:430,top:40,right:990,bottom:460}:left?{left:10,top:40,right:570,bottom:460}:{left:220,top:40,right:780,bottom:430};
 }
 if(depth==='far')return{left:0,top:330,right:1000,bottom:680};
 if(subject==='river'||subject==='wave')return{left:0,top:620,right:1000,bottom:1000};
 if(subject==='bridge')return left?{left:0,top:400,right:645,bottom:770}:right?{left:355,top:400,right:1000,bottom:770}:{left:60,top:400,right:940,bottom:770};
 if(subject==='house'||subject==='hut'||subject==='farm')
  // Round 9: left-of-centre, clear of the centre-back mid spot —
  // at centre the house sat exactly behind the scooter.
  return hasForeground&&!left&&!right?{left:24,top:300,right:320,bottom:640}
   :right?{left:520,top:390,right:980,bottom:760}:left?{left:20,top:390,right:480,bottom:760}:{left:280,top:390,right:720,bottom:760};
 if(subject==='tree')return right||midIndex>0?{left:760,top:180,right:1000,bottom:760}:{left:0,top:180,right:240,bottom:760};
 if(depth==='foreground')return{left:322,top:430,right:678,bottom:895};
 const spots:Slot[]=hasForeground
  // Round 9: the centre-back spot rides higher and smaller — at
  // 350..630 the scooter sat behind the foreground gorillas and
  // only its handlebar showed.
  ?[{left:16,top:400,right:336,bottom:770},{left:664,top:400,right:984,bottom:770},{left:368,top:300,right:632,bottom:548},{left:96,top:252,right:340,bottom:472},{left:660,top:252,right:904,bottom:472}]
  :[{left:36,top:380,right:452,bottom:800},{left:548,top:380,right:964,bottom:800},{left:330,top:318,right:670,bottom:592},{left:96,top:252,right:340,bottom:472},{left:660,top:252,right:904,bottom:472}];
 return spots[midIndex%spots.length];
}
/** Staged composition v2 (general): plural/cluster subjects become
 * overlapping instances at varied scale, far subjects become layered
 * ranges, a foreground river becomes a lower-third water plane with
 * banks, and detail is ordered by depth (cloud behind ranges, forest
 * behind houses, foreground framing last). Prompt-only: every choice
 * is read from the prompt's own words. */
/** Composition plan: subject placement
 * as frame fractions. The engine still draws every shape itself; the
 * model controls composition/depth/scale, never pixels. */
export interface VectorCompositionPlan{subjects:{subject:string;x:number;y:number;scale:number;depth?:SceneDepth}[]}
export function parseVectorCompositionPlan(raw:unknown):VectorCompositionPlan|null{
 const row=Array.isArray(raw)?raw[0]:raw;
 const corr=(row as any)?.correction??row;
 const list=(corr as any)?.subjects;
 if(!Array.isArray(list))return null;
 const subjects=list.filter((v:any)=>v&&typeof v.subject==='string'&&[v.x,v.y,v.scale].every((n:any)=>typeof n==='number'&&Number.isFinite(n)))
  .map((v:any)=>({subject:String(v.subject).toLowerCase(),x:Math.max(0,Math.min(1,v.x)),y:Math.max(0,Math.min(1,v.y)),
   scale:Math.max(0.4,Math.min(2.2,v.scale)),...( ['sky','far','mid','foreground'].includes(v.depth)?{depth:v.depth as SceneDepth}:{})}));
 return subjects.length?{subjects:subjects.slice(0,8)}:null;
}
/** Atmospheric depth grading (general): far layers lighten and cool
 * toward the sky, foreground layers deepen — the value separation a
 * professional poster uses to read depth without outlines. Mid/hero
 * colours stay exactly as prompted. */
export function depthToneColor(hex:string,depth:SceneDepth):string{
 const m=hex.match(/^#([0-9a-f]{6})$/i);if(!m||depth==='mid')return hex;
 const target=depth==='far'?[207,224,226]:depth==='sky'?[247,232,208]:[16,34,54];
 const amount=depth==='far'?0.3:depth==='sky'?0.07:0.3;
 const n=parseInt(m[1]!,16),rgb=[n>>16,(n>>8)&255,n&255];
 return '#'+rgb.map((v,i)=>Math.round(v+(target[i]!-v)*amount).toString(16).padStart(2,'0')).join('');
}
/** Deterministic self-critique: the engine judges its own scene the way
 * a reviewer would — sun must stay circular, subjects inside the frame,
 * no near-black mass dominating, palette limited, sky not empty, value
 * range wide enough to read depth, warm/cool balance present. */
export function critiqueVectorScene(graphic:{paths:VectorPath[]}):{score:number;issues:string[]}{
 const issues:string[]=[];let score=100;
 const sun=graphic.paths.find(p=>/sun disc \/ disc|^Sun \d+ \/ circular sun$/i.test(p.name));
 if(sun){const xs=sun.nodes.map(n=>n.x),ys=sun.nodes.map(n=>n.y);
  const w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);
  if(w&&Math.abs(w/h-1)>0.08){score-=25;issues.push('sun not circular');}}
 const fills=new Map<string,number>();
 for(const path of graphic.paths){if(path.fill&&path.fill!=='none')fills.set(path.fill,(fills.get(path.fill)??0)+1);}
 if(fills.size>42){score-=10;issues.push('palette too scattered: '+fills.size+' fills');}
 const lum=(hex:string)=>{const m=hex.match(/^#([0-9a-f]{6})$/i);if(!m)return 1;
  const n=parseInt(m[1]!,16);return (0.299*(n>>16)+0.587*((n>>8)&255)+0.114*(n&255))/255;};
 const dark=[...fills].filter(([f])=>lum(f)<0.16).reduce((a,[,c])=>a+c,0);
 if(graphic.paths.length&&dark/graphic.paths.length>0.34){score-=15;issues.push('dark mass dominates');}
 const bbox=(re:RegExp)=>graphic.paths.filter(p=>re.test(p.name)).map(p=>({x0:Math.min(...p.nodes.map(n=>n.x)),x1:Math.max(...p.nodes.map(n=>n.x)),y0:Math.min(...p.nodes.map(n=>n.y)),y1:Math.max(...p.nodes.map(n=>n.y))}));
 const overlaps=(a:any,b:any)=>a.x0<b.x1&&b.x0<a.x1&&a.y0<b.y1&&b.y0<a.y1;
 const roofs=bbox(/(house|roof) \/ roof$|^House \d+ \/ cottage \/ front pitched roof$/i),chimneys=bbox(/house \/ chimney$/i);
 if(chimneys.some(c=>!roofs.some(r=>overlaps(c,r)))){score-=20;issues.push('chimney floating off roof');}
 const river=bbox(/river plane/i)[0],piers=bbox(/pier \/ (left|right)$/i);
 if(river&&piers.some(p=>p.y1<river.y0+8)){score-=20;issues.push('bridge pier not reaching water');}
 if(river&&piers.some(p=>p.y1>river.y0+150)){score-=20;issues.push('bridge pier stilt too deep into water');}
 const clouds=bbox(/cumulus/i);if(clouds.length&&Math.max(...clouds.map(c=>c.x1))-Math.min(...clouds.map(c=>c.x0))>900){score-=15;issues.push('cloud mass dominates sky');}
 if(sun&&Math.min(...sun.nodes.map(n=>n.y))<35){score-=20;issues.push('sun clipped by frame top');}
 const ripples=bbox(/ripple|reflection/i);
 if(river&&ripples.some(r=>r.y0<river.y0-4)){score-=15;issues.push('ripple/reflection above water plane');}
 const roofSizes=roofs.map(r=>Math.round(r.x1-r.x0));
 if(roofSizes.length>1&&new Set(roofSizes).size===1){score-=10;issues.push('cluster instances identical size');}
 const top=graphic.paths.filter(p=>p.nodes.some(n=>n.y<330)).length;
 if(top<4){score-=15;issues.push('sky empty');}
 const lums=[...fills.keys()].map(lum);
 if(lums.length>3&&Math.max(...lums)-Math.min(...lums)<0.35){score-=15;issues.push('flat value range: depth will not read');}
 const warmCool=[...fills.keys()].map(f=>{const m=f.match(/^#([0-9a-f]{6})$/i);if(!m)return 0;
  const n=parseInt(m[1]!,16);return (n>>16)-(n&255);}).filter(v=>Math.abs(v)>24);
 if(warmCool.length>5){const warm=warmCool.filter(v=>v>0).length/warmCool.length;
  if(warm>0.92||warm<0.08){score-=10;issues.push('no warm/cool balance');}}
 if(graphic.paths.length>80&&!graphic.paths.some(p=>/texture|sparkle|foliage dab|water (?:surface|ripple).*ripple|near water ripple|branch sweep|(?:grass tuft|reed clump) blade/i.test(p.name))){score-=12;issues.push('flat masses: no surface detail');}
 const banks=bbox(/bank (slope|right|left)$/i);
 if(banks.some(b=>lum(graphic.paths.find(p=>/bank (slope|right|left)$/i.test(p.name))?.fill??'#ffffff')<0.22&&(b.y1-b.y0)>260)){score-=12;issues.push('foreground bank dark slab dominates');}
 // Quality gate (richness floor): a scene can also fail by being
 // THIN — sparse foreground, no dark framing value, tiny cluster.
 // Penalising only excess made every round remove density until the
 // scene emptied; the gate now guards both directions.
 const nativeSky=graphic.paths.find(p=>/^Background Sky \/ sky plane$/i.test(p.name));
 const nativeTerrain=graphic.paths.some(p=>/^Land \d+ \/ continuous distant terrain/i.test(p.name));
 if(nativeSky&&nativeTerrain){
  // NaturalLandscape has a real aspect band and semantic plane names rather
  // than the older staged recipe labels. Judge its actual geometry, not label
  // counts from a different renderer or a mandatory near-black palette.
  const frame=bbox(/^Background Sky \/ sky plane$/i)[0]!;
  const w=frame.x1-frame.x0,h=frame.y1-frame.y0;
  const plants=graphic.paths.filter(p=>/^Plant \d+ \/ (?:wild grass tuft|slender reed clump) blade \d+$/i.test(p.name));
  const foregroundPlants=plants.filter(p=>p.nodes.some(n=>n.y>=frame.y0+h*.75));
  const groups=new Set(foregroundPlants.map(p=>p.name.split(' / ')[0]));
  if(graphic.paths.length>120&&(groups.size<3||foregroundPlants.length<18)){score-=15;issues.push('sparse foreground: scene too thin ('+groups.size+' plant groups)');}
  if(graphic.paths.length>200&&foregroundPlants.length<25){score-=10;issues.push('foreground detail too sparse');}
  const framing=graphic.paths.filter(p=>/^Land \d+ \/ (?:left|right) foreground rock bank$/i.test(p.name)&&p.closed&&lum(nativeSky.fill??'none')-lum(p.fill??'none')>=.22).map(p=>flattenNodes(p.nodes,true,10));
  const inside=(x:number,y:number,points:{x:number;y:number}[])=>{
   let hit=false;for(let i=0,j=points.length-1;i<points.length;j=i++){
    const a=points[i]!,b=points[j]!;
    if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)hit=!hit;
   }return hit;
  };
  let covered=0;
  for(let j=0;j<12;j++)for(let i=0;i<24;i++){
   const x=frame.x0+w*(i+.5)/24,y=frame.y0+h*(.66+.34*(j+.5)/12);
   if(framing.some(poly=>inside(x,y,poly)))covered++;
  }
  if(graphic.paths.length>120&&covered/288<.09){score-=12;issues.push('no dark framing value: depth contrast missing');}
 }else{
  const forePaths=graphic.paths.filter(p=>/foreground/i.test(p.name)).length;
  if(graphic.paths.length>120&&forePaths<45){score-=15;issues.push('sparse foreground: scene too thin ('+forePaths+' foreground paths)');}
  const darkArea=graphic.paths.filter(p=>p.fill&&lum(p.fill)<0.22).reduce((a,p)=>{const xs=p.nodes.map(n=>n.x),ys=p.nodes.map(n=>n.y);return a+(Math.max(...xs)-Math.min(...xs))*(Math.max(...ys)-Math.min(...ys));},0);
  if(graphic.paths.length>120&&darkArea<90000){score-=12;issues.push('no dark framing value: depth contrast missing');}
  const coralPaths=graphic.paths.filter(p=>/coral|reeds/i.test(p.name)).length;
  if(graphic.paths.length>200&&coralPaths<25){score-=10;issues.push('foreground detail too sparse');}
 }
 if(roofs.length>=2&&roofSizes.reduce((a,b)=>a+b,0)<200){score-=12;issues.push('house cluster too small to read');}
 const reeds=bbox(/reeds (left|right) blade/i);
 if(reeds.length&&Math.max(...reeds.map(r=>r.y1-r.y0))>300){score-=10;issues.push('foreground reeds flame-tall');}
 return {score,issues};
}
function composeStagedScene(prompt:string,plan?:VectorCompositionPlan|null,seed=0):VectorDrawingDirection|null{
 const staged=extractStagedSubjects(prompt);
 if(staged.length<3)return null;
 const variant:VectorSceneVariant=/sunset|sunrise|dusk|dawn/i.test(prompt)||/সূর্যাস্ত|সন্ধ্যা|शाम|सूर्यास्त|संध्या/.test(prompt)?'sunset':/night/i.test(prompt)||/রাতে|रात/.test(prompt)?'night':/monsoon|rain/i.test(prompt)||/বর্ষা|बारिश/.test(prompt)?'monsoon':'day';
 const commands:VectorDrawingInstruction[]=[],groups:NonNullable<VectorDrawingDirection['groups']>=[],parts:VectorGenerationContract['parts'][number][]=[];
 const d=D.absolute();
 // Prompt-stated aspect ratio (e.g. "aspect ratio 3:2"): the scene is
 // composed inside that frame band on the square artwork. Subjects are
 // placed into remapped slots so their proportions never squash (a sun
 // stays a circle); landscape planes map into the band.
 const ar=prompt.match(/aspect ratio\s*(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)/i);
 const ratio=ar?parseFloat(ar[1]!)/parseFloat(ar[2]!):1;
 const framed=ratio>0.2&&ratio<5&&Math.abs(ratio-1)>0.01;
 const fw=framed?(ratio>=1?1000:1000*ratio):1000,fh=framed?(ratio>=1?1000/ratio:1000):1000;
 const fox=(1000-fw)/2,foy=(1000-fh)/2,fsx=fw/1000,fsy=fh/1000;
 const frameSlot=(slot:Slot):Slot=>({left:fox+slot.left*fsx,top:foy+slot.top*fsy,right:fox+slot.right*fsx,bottom:foy+slot.bottom*fsy});
 const add=(paths:VectorPath[],id:string,name:string,raw=false,toneExempt=false)=>{
  const start=commands.length;
  // Round 10: brain subjects keep their own colours in the
  // foreground — the depth darkening turned the gorilla into a
  // black mass (its body is already near-black).
  const depth:SceneDepth=toneExempt?'mid':/stage-ridge|stage-far/.test(id)?'far':/stage-detail|stage-fore/.test(id)?'foreground':/stage-cloud|stage-sky/.test(id)?'sky':'mid';
  paths.forEach((path0,i)=>{const path=depth==='mid'||/sun|accessory/i.test(path0.name)?path0:{...path0,
   ...(path0.fill?{fill:depthToneColor(path0.fill,depth)}:{}),
   ...(path0.stroke&&path0.stroke!=='none'?{stroke:depthToneColor(path0.stroke,depth)}:{})};
   commands.push({kind:'path',path:{...path,pathId:id+'-'+i,
   nodes:path.nodes.map(n=>{const c=(v:number)=>Math.max(0,Math.min(1000,v));
    const mx=(v:number)=>raw?v:fox+v*fsx,my=(v:number)=>raw?v:foy+v*fsy;
    return {...n,x:c(mx(n.x)),y:c(my(n.y)),...(n.in?{in:[c(mx(n.in[0])),c(my(n.in[1]))] as [number,number]}:{}),...(n.out?{out:[c(mx(n.out[0])),c(my(n.out[1]))] as [number,number]}:{})};})}});});
  if(paths.length){if(paths.length>=2)groups.push({id,name,members:paths.map((_,i)=>id+'-'+i)});
   if(!parts.some(part=>part.name===paths[0]!.name))parts.push({name:paths[0]!.name,minPaths:1,minSpan:6});}
  return start;
 };
 const bg=planVectorBackground('sky',variant,{celestial:!staged.some(s=>s.subject==='sun')});
 const bgPlaced=placeDirection(bg,{left:0,top:0,right:1000,bottom:1000},'Staged background: ','stage-bg-',
  name=>!/contact shadow|celestial \/ glow ring|clouds \/ 3|background clouds|background land|background depth/i.test(name));
 const peach=/peach|orange sunset/i.test(prompt);
 // Gradient sky replaces the flat mid-air/horizon bands entirely.
 add(bgPlaced.paths.filter(path=>!peach||!/mid-air|horizon-glow/.test(path.name)).map(path=>peach?{...path,fill:/horizon-glow/.test(path.name)?'#f9cd96':/mid-air/.test(path.name)?'#f6b57e':/sky/.test(path.name)?'#f0a868':path.fill,
   // Smooth poster sky: one vertical gradient, no visible band edges.
   gradient:/sky$/.test(path.name)?{kind:'linear' as const,angle:90,stops:[{offset:0,color:'#ee9a5f'},{offset:0.55,color:'#f4ae72'},{offset:1,color:'#f9cd96'}]}:undefined,paintStack:undefined}:path),
  'stage-background','Staged background');
 // One smooth sky only: no two-tone wash blob / diagonal wedge.
 const has=(subject:string)=>staged.some(s=>s.subject===subject);
 const entryOf=(subject:string)=>staged.find(s=>s.subject===subject);
 const recolor=(entry:StagedSubject,paths:VectorPath[],tone=0):VectorPath[]=>paths
  .filter(path=>!(entry.subject==='mountain'&&/snow/i.test(path.name)&&!/snow/i.test(prompt)))
  .map(path=>{
   const flat=(fill:string)=>!path.closed?{...path,stroke:fill,gradient:undefined,paintStack:undefined,appearance:undefined}:{...path,fill,gradient:undefined,paintStack:undefined,stroke:'none',width:0,appearance:undefined};
   if(entry.subject==='sun')return flat('#f6e7c8');
   if(entry.subject==='mountain'&&/teal|dusty blue|silhouette/i.test(prompt)){
    const mains=['#93b8ba','#6d97a3','#587d8c'],shades=['#74a3a8','#4a6d84','#3d6274'];
    return flat(/shade|seam/i.test(path.name)?shades[tone]!:mains[tone]!);
   }
   if(entry.subject==='bridge')
    return flat('#22344d');
   if(entry.subject==='house'){
    if(/roof/i.test(path.name)&&/crimson|red/i.test(prompt))return flat(/shade|tiles/i.test(path.name)?['#8e2434','#7d1f30','#9c2a3a'][tone]!:['#a83a44','#9c333f','#b2434e'][tone]!);
    if(/wall|plinth/i.test(path.name)&&/slate/i.test(prompt))return flat(/plinth/i.test(path.name)?'#35465c':['#3d4f63','#35465c','#46586e'][tone]!);
    if(/knob/i.test(path.name))return flat('#e8bd62');
    if(/(window|door).*glass|door \/ window/i.test(path.name)&&/golden|amber|glowing/i.test(prompt))return flat('#f7c948');
    if(/window|door/i.test(path.name))return flat('#2c3a4e');
    if(/bush/i.test(path.name))return flat('#3a6e68');
    if(/chimney/i.test(path.name))return flat('#35465c');
   }
   return path;
  });
 const placeSubject=(entry:StagedSubject,slotIn0:Slot,id:string,label:string,tone=0)=>{
  if(entry.count&&entry.count>1&&!id.includes('-copy')){
   // Round 14: two-row copies — three-plus copies stand in a
   // back row and a front row instead of one shrinking strip,
   // so each copy reads near single-subject size.
   const rows=entry.count>=3?2:1,cols=Math.ceil(entry.count/rows);
   const w=(slotIn0.right-slotIn0.left)/cols,h=(slotIn0.bottom-slotIn0.top)/rows;
   for(let i=0;i<entry.count;i++){
    const row=Math.floor(i/cols),col=i%cols;
    const rowCount=row===rows-1?entry.count-cols*(rows-1):cols;
    const xOff=(cols-rowCount)*w/2;
    placeSubject({...entry,count:1},{left:slotIn0.left+xOff+col*w,top:slotIn0.top+row*h,right:slotIn0.left+xOff+(col+1)*w,bottom:slotIn0.top+(row+1)*h},id+'-copy'+i,label,tone);
   }
   return;
  }
  // Scale adjectives in the prompt are composition instructions:
  // "enormous/huge/massive" subjects are staged larger, "small/tiny" smaller.
  const atS=entry.clause.toLowerCase().indexOf(entry.subject.toLowerCase());
  const nearClause=atS>=0?entry.clause.slice(Math.max(0,atS-40),atS+entry.subject.length+16):entry.clause;
  const scaleWord=/enormous|huge|massive|giant|towering/i.test(nearClause)?1.95:/\b(small|tiny|little)\b/i.test(nearClause)?0.6:1;
  const grown:Slot=scaleWord===1?slotIn0:(()=>{const cx=(slotIn0.left+slotIn0.right)/2,cy=(slotIn0.top+slotIn0.bottom)/2,
   w=(slotIn0.right-slotIn0.left)*scaleWord,h=(slotIn0.bottom-slotIn0.top)*scaleWord;
   return {left:cx-w/2,top:Math.max(24,cy-h/2),right:cx+w/2,bottom:cy+h/2};})();
  const slotIn:Slot=entry.subject==='sun'?{left:grown.left+18,top:grown.top+28,right:grown.right-18,bottom:grown.bottom-10}:grown; // celestial margin: never clipped by frame
  const planned=plan?.subjects.find(v=>v.subject===entry.subject);
  // Model plan shifts/scales the engine slot; cluster instances keep
  // their relative offsets instead of stacking on one planned centre.
  const slot:Slot=planned?(()=>{const w=(slotIn.right-slotIn.left)*planned.scale,h=(slotIn.bottom-slotIn.top)*planned.scale;
   const cx=(slotIn.left+slotIn.right)/2+(planned.x*1000-(entry.slot.left+entry.slot.right)/2)*0.6;
   const cy=(slotIn.top+slotIn.bottom)/2+(planned.y*1000-(entry.slot.top+entry.slot.bottom)/2)*0.6;
   return {left:cx-w/2,top:cy-h/2,right:cx+w/2,bottom:cy+h/2};})():slotIn;
  let dir:VectorDrawingDirection|null=null;
  dir=planClauseSubject(entry.clause,entry.subject,false);
  // Round 21: sixteen staged subjects lighten micro-detail so
  // the whole scene fits the editable path budget.
  // Round 31: lighten by TOTAL copies (counted copies inside
  // one staged entry count too — twenty-six gorillas in a
  // three-subject scene bust the budget at the old tier).
  const stagedCopies=staged.reduce((n,e)=>n+(e.count??1),0);
  if(dir&&stagedCopies>=26)dir=lightenCrowdedDirection(dir,11); // round 31: twenty-six staged copies/subjects
  else if(dir&&stagedCopies>=25)dir=lightenCrowdedDirection(dir,9); // round 30: twenty-five staged subjects
  else if(dir&&stagedCopies>=24)dir=lightenCrowdedDirection(dir,8); // round 29: twenty-four staged subjects
  else if(dir&&stagedCopies>=23)dir=lightenCrowdedDirection(dir,7); // round 28: twenty-three staged subjects
  else if(dir&&stagedCopies>=22)dir=lightenCrowdedDirection(dir,6); // round 27: twenty-two staged subjects
  else if(dir&&stagedCopies>=21)dir=lightenCrowdedDirection(dir,5); // round 26: twenty-one staged subjects
  else if(dir&&stagedCopies>=20)dir=lightenCrowdedDirection(dir,4); // round 25: twenty staged subjects
   else if(dir&&stagedCopies>=18)dir=lightenCrowdedDirection(dir,3);
  else if(dir&&stagedCopies>=16)dir=lightenCrowdedDirection(dir,2);
  if(!dir)return;
  const plainSun=entry.subject==='sun'&&/circular|disc|poster|flat/i.test(prompt);
  const brainSubject=(VECTOR_FORGE_BRAIN_SUBJECTS as readonly string[]).includes(entry.subject);
  const {paths}=placeDirection(dir,frameSlot(slot),label,id+'-',
   // Brain parts named "Detail / ..." are the naming parts (scooter
   // seat, excavator bucket) — the 105 detail-layer filter must not
   // strip them in a staged scene (round 6 eye check).
   name=>!/ground shadow|^ground[ /]/i.test(name)&&(brainSubject||!/detail/i.test(name))
    &&!(entry.subject==='sun'&&/^cloud \//i.test(name))
    &&!(plainSun&&/sun ray/i.test(name))
    &&!(entry.subject==='bridge'&&has('river')&&/^water/i.test(name))
    &&!(entry.subject==='house'&&/smoke|garden path|stepping stone/i.test(name))
    &&!(entry.subject==='mountain'&&/foothill|pine/i.test(name)),
   ['bridge','cloud'].includes(entry.subject));
  const anchored=entry.subject==='bridge'?paths.map(path=>/pier \/ (left|right)$/i.test(path.name)
    ?{...path,nodes:path.nodes.map(n=>n.y>Math.max(...path.nodes.map(m=>m.y))-30?{...n,y:Math.min(845,n.y+150),...(n.in?{in:[n.in[0],Math.min(845,n.in[1]+150)] as [number,number]}:{}),...(n.out?{out:[n.out[0],Math.min(845,n.out[1]+150)] as [number,number]}:{})}:n)}:path):paths;
  add(recolor(entry,anchored,tone),id,label.trim(),true,brainSubject);
  if(entry.subject==='bridge'){const feet=anchored.filter(path=>/pier \/ (left|right)$/i.test(path.name)).flatMap(path=>{
   const xs=path.nodes.map(n=>n.x),ys=path.nodes.map(n=>n.y),cx=(Math.min(...xs)+Math.max(...xs))/2000,by=Math.max(...ys)/1000;
   return d.reflection('Staged mid / Pier reflection',cx,Math.min(by+0.005,0.755),0.13,'#22344d',4,9).map(r=>({...r,nodes:r.nodes.map(n=>({...n,y:Math.min(828,n.y)}))}));});
   if(feet.length)add(feet,id+'-feet','bridge pier footing (mid)',true);}
 };
 const ordered=[...staged].sort((a,b)=>a.z-b.z);
 // Sky: sun first, then cloud cluster behind the ranges.
 ordered.filter(e=>e.depth==='sky'&&e.subject!=='cloud').forEach((e,i)=>placeSubject(e,e.slot,'stage-sky-'+i,'Staged sky: '));
 if(has('cloud')){
  const turq=/turquoise/i.test(prompt);
  const fill=turq?'#7fc4c0':'#eef4f6',shade=turq?'#5da8a4':'#cfdde8';
  const cluster=/massive|clouds|cumulus|background/i.test(prompt); void cluster;
  const clouds:VectorPath[]=[
   // Value-stepped masses: back darkest, front lightest, so the
   // overlapping scallops read as separate poster layers.
   ...d.cumulus('Staged sky / Cumulus back',0.56,0.3,0.92,turq?'#4f969c':shade,'#f7f0dc',turq?'#3f7f88':shade),
   ...d.cumulus('Staged sky / Cumulus main',0.79+seed*0.02,0.26-seed*0.012,1.42-seed*0.05,fill,'#f7f0dc',shade),
   ...d.cumulus('Staged sky / Cumulus front',0.96,0.36,0.72,turq?'#95d2cb':fill,'#f7f0dc',turq?'#7fc4c0':shade),
  ];
  add(clouds,'stage-cloud','cloud (sky)'); // ivory rim+crescents kept: lit edge, not flat blob
 }
 // Far: overlapping ranges when plural/silhouettes/depth, else one.
 ordered.filter(e=>e.depth==='far').forEach((e,i)=>{
  if(e.subject==='mountain'&&/mountains|silhouettes|overlapping|depth|ranges|layered/i.test(prompt)||e.subject==='mountain'&&/পাহাড়|पहाड़|স্তরিত|परतदार/.test(prompt)){
   // Layered rounded ridges (atmospheric depth), not sharp triangles.
   const teal=/teal|dusty blue|silhouette/i.test(prompt);
   const tones=teal?[['#a9c6c4','#86acae'],['#6d97a3','#4a6d84'],['#4d7282','#37586a']]
    :[['#a8b8c8','#8a9db2'],['#7d94ac','#5d748c'],['#5d748c','#43586c']];
   const ridgeBack=d.ridge('Staged far / Ridge back',[[0.08,0.5],[0.3,0.42],[0.52,0.5],[0.78,0.44]],0.69,tones[0]![0]!,tones[0]![1]!);
   const ridgeMid=d.ridge('Staged far / Ridge mid',[[0.22,0.55],[0.46,0.46-seed*0.02],[0.68,0.4+seed*0.015],[0.92,0.52]],0.7,tones[1]![0]!,tones[1]![1]!);
   add(ridgeBack,'stage-ridge-back','ridge back (far)');
   // Illustrator Blend tool: atmospheric intermediate ridge.
   add([...blendPaths(ridgeBack[0]!,ridgeMid[0]!,1,'Staged far / Ridge blend'),...ridgeMid],'stage-ridge-mid','ridge mid (far)');
   add(d.ridge('Staged far / Ridge front',[[0.55,0.58],[0.8,0.52],[1.0,0.6]],0.71,tones[2]![0]!,tones[2]![1]!),'stage-ridge-front','ridge front (far)');
  }else placeSubject(e,e.slot,'stage-far-'+i,'Staged far: ');
 });
 // River as a lower-third water plane with a curved far bank.
 if(has('river')||has('wave')){
  const turq=/turquoise/i.test(prompt);
  const water:VectorPath[]=[
   d.blob('Staged foreground / River plane',[[0,0.665],[0.25,0.635],[0.55,0.655],[0.8,0.63],[1,0.66],[1,1],[0,1]],turq?'#57b3b0':'#4d84a8','none',0,0.55),
   d.blob('Staged foreground / River deep channel',[[0,0.80],[0.25,0.76],[0.55,0.79],[0.85,0.77],[1,0.79],[1,1],[0,1]],turq?'#3d8f96':'#33617f','none',0,0.6),
   {...d.blob('Staged foreground / River light band',[[0,0.7],[0.3,0.675],[0.6,0.69],[1,0.675],[1,0.74],[0.6,0.76],[0.3,0.745],[0,0.76]],turq?'#79c6c0':'#6d9cba','none',0,0.5),appearance:{opacity:0.55}},
   d.taper('Staged foreground / River far bank',[[0,0.665],[0.25,0.635],[0.55,0.655],[0.8,0.63],[1,0.66]],[0.004,0.005,0.005,0.005,0.004],'#6f9a94'),
   ...d.reflection('Staged foreground / River ripples left',0.18,0.72,0.12,'#cfe8e2',5,3),
   ...d.reflection('Staged foreground / River ripples centre',0.52,0.76,0.16,'#cfe8e2',6,7),
   ...d.reflection('Staged foreground / River ripples right',0.84,0.72,0.11,'#cfe8e2',5,11),
   ...(/reflection|reflect/i.test(prompt)?[{...d.ellipse('Staged foreground / Sun reflection disc',0.24,0.92,0.13,0.075,'#f6e7c8'),appearance:{opacity:0.42}},...d.reflection('Staged foreground / Sun reflection',0.27,0.695,0.30,'#f6e7c8',8,5)]:[]),
  ];
  add(water,'stage-river','river (foreground)');
 }
 // Pine forest behind the mid subjects.
 if(/pine|evergreen/i.test(prompt)){
  const forest:VectorPath[]=[];
  [[0.03,0.76,0.44],[0.085,0.75,0.34],[0.135,0.74,0.26],[0.76,0.71,0.34],[0.825,0.71,0.42],[0.89,0.72,0.48],[0.945,0.72,0.38],[0.99,0.73,0.44]].forEach(([x,y,h],i)=>
   forest.push(...d.pine('Staged mid / Pine forest '+(i+1),x!+seed*0.008*(i%2?1:-1),y!,h!*(1+seed*0.05*(i%2?1:-1)),['#22344d','#1e3049','#273d57'][i%3]!,'#3d5a78')));
  add(forest,'stage-forest','pine forest (mid)');
 }
 // Mid: bridge, then house cluster (plural/cluster/village), then rest.
 ordered.filter(e=>e.depth==='mid'&&e.subject==='bridge').forEach((e,i)=>{
  // Logical anchorage: abutment banks under both deck ends, so the
  // deck lands on ground instead of ending in air.
  const deckY=(e.slot.top+(e.slot.bottom-e.slot.top)*0.52)/1000;
  const deckRight=(e.slot.left+(e.slot.right-e.slot.left)*0.928)/1000;
  add([d.blob('Staged mid / Bridge abutment left',[[0,deckY+0.055],[0.035,deckY+0.035],[0.07,deckY+0.045],[0.075,deckY+0.065],[0.03,deckY+0.075],[0,deckY+0.07]],'#2c445c','none',0,0.35),
   // Far abutment: rocky bank rising to meet the deck end and running
   // on into the house bank — the deck lands, never ends in air.
   // Stone end-pier under the deck end, tapering into the water and
   // merging toward the far bank — support, not a floating boulder.
   d.poly('Staged mid / Bridge abutment right',[[deckRight-0.007,deckY-0.02],[deckRight+0.007,deckY-0.02],[deckRight+0.012,deckY+0.2],[deckRight+0.02,deckY+0.3],[deckRight-0.014,deckY+0.3],[deckRight-0.009,deckY+0.18]],'#46586e'),
   d.blob('Staged mid / Bridge abutment facet',[[deckRight-0.02,deckY+0.26],[deckRight+0.015,deckY+0.24],[deckRight+0.045,deckY+0.3],[deckRight+0.02,deckY+0.34],[deckRight-0.025,deckY+0.32]],'#576d7e','none',0,0.6)],
   'stage-bridge-abutments','bridge abutments (mid)');
  placeSubject(e,e.slot,'stage-bridge-'+i,'Staged mid: ');
 });
 ordered.filter(e=>e.depth==='mid'&&e.subject!=='bridge'&&!(e.subject==='tree'&&/pine|evergreen/i.test(prompt)))
  // Round 12: houses claim the back first, then z order (front
  // row + small subjects last, never covered).
  .sort((a,b)=>Number(['house','hut','farm'].includes(b.subject))-Number(['house','hut','farm'].includes(a.subject))||a.z-b.z)
  .forEach((e,i)=>{
  if((e.subject==='house'||e.subject==='hut')&&/cottages|houses|cluster|village|homes/i.test(prompt)){
   const grounded=has('river')||has('wave');
   if(grounded)add([d.blob('Staged mid / House bank slope',[[0.55,0.9],[0.62,0.74],[0.74,0.66],[0.87,0.645],[1,0.66],[1,1],[0.68,1],[0.58,0.95]],'#3d5468','none',0,0.45),
    d.blob('Staged mid / House bank facet',[[0.66,0.78],[0.78,0.71],[0.9,0.72],[0.93,0.79],[0.8,0.84],[0.69,0.83]],'#4c677a','none',0,0.7)],'stage-house-bank','house bank (mid)');
   const s=grounded?{left:642,top:478,right:946,bottom:692}:e.slot,w=s.right-s.left,h=s.bottom-s.top;
   const at=(fx:number,fy:number,fw:number,fh:number):Slot=>({left:s.left+fx*w,top:s.top+fy*h,right:s.left+(fx+fw)*w,bottom:s.top+(fy+fh)*h});
   placeSubject(e,at(0.42,0.02,0.60,0.56),'stage-house-back','Staged mid: House cluster back ',0);
   placeSubject(e,at(0.18,0.22,0.62,0.66),'stage-house-mid','Staged mid: House cluster mid ',1);
   placeSubject(e,at(-0.04,0.40,0.62,0.58),'stage-house-front','Staged mid: House cluster front ',2);
  }else placeSubject(e,e.slot,'stage-mid-'+i,'Staged mid: ');
 });
 ordered.filter(e=>e.depth==='foreground'&&e.subject!=='river'&&e.subject!=='wave')
  .forEach((e,i)=>placeSubject(e,e.slot,'stage-fore-'+i,'Staged foreground: '));
 // Foreground framing: rocky banks, vegetation, reeds, reflections,
 // cropped evergreen — read from the prompt's foreground words.
 const fore:VectorPath[]=[];
 if(/rock|bank|foreground|vegetation/i.test(prompt)){
  // Irregular rocky bank: jagged crest grounding the mid subjects,
  // facet planes and scrub patches instead of one flat slab.
  fore.push(d.blob('Staged foreground / Rocky bank right',[[0.56,0.94],[0.64,0.82],[0.71,0.85],[0.78,0.76],[0.86,0.8],[0.92,0.73],[0.97,0.77],[1,0.74],[1,1],[0.68,1],[0.59,0.96]],'#2c3a55','none',0,0.45));
  fore.push(d.blob('Staged foreground / Bank rock facet right 1',[[0.72,0.86],[0.77,0.79],[0.83,0.82],[0.8,0.9],[0.73,0.91]],'#4c6174','none',0,0.6));
  fore.push(d.blob('Staged foreground / Bank rock facet right 2',[[0.87,0.85],[0.91,0.8],[0.96,0.83],[0.94,0.9],[0.88,0.9]],'#546a7c','none',0,0.6));
  fore.push(d.blob('Staged foreground / Bank rock facet right 3',[[0.64,0.94],[0.7,0.9],[0.75,0.94],[0.7,0.98],[0.65,0.97]],'#475c6e','none',0,0.35));
  fore.push(d.blob('Staged foreground / Bank vegetation right',[[0.7,0.92],[0.8,0.88],[0.9,0.89],[1,0.88],[0.95,0.92],[0.82,0.93],[0.74,0.94]],'#3a6e68'));
  fore.push(d.blob('Staged foreground / Rocky bank left',[[0,0.84],[0.08,0.78],[0.15,0.82],[0.22,0.8],[0.3,0.87],[0.34,0.95],[0.2,1],[0,1]],'#2c3a55','none',0,0.45));
  fore.push(d.blob('Staged foreground / Bank rock facet left',[[0.08,0.82],[0.15,0.8],[0.2,0.88],[0.12,0.93],[0.05,0.9]],'#4c6174','none',0,0.35));
  // Scatter Brush stones along the bank crest + Live Corners facets.
  fore.push(d.blob('Staged foreground / Bank vegetation left',[[0,0.86],[0.1,0.81],[0.2,0.85],[0.26,0.9],[0.14,0.95],[0,0.94]],'#3a6e68'));
 }
 if(/coral|wild grasses|shrubs|grasses/i.test(prompt)){
  [[0.66,0.88],[0.74,0.84],[0.82,0.82],[0.9,0.84],[0.97,0.88],[0.12,0.9],[0.2,0.94],[0.28,0.96]].forEach(([x,y],i)=>
   fore.push(...d.reedClump('Staged foreground / Coral tuft '+(i+1),x!,y!,0.125,'#d94f52','#9e2f45',i+3,10)));
  // Layered vegetation mounds along the bank slope: blue-green and
  // coral shrub masses overlapping, so the bank is planted, not slab.
  [[0.68,0.9,'#2f5f63'],[0.78,0.87,'#3a6e68'],[0.88,0.88,'#2f5f63'],[0.96,0.9,'#3a6e68'],[0.1,0.93,'#2f5f63'],[0.22,0.95,'#3a6e68']].forEach(([x,y,c],i)=>
   fore.push(d.blob('Staged foreground / Shrub mound '+(i+1),[[(x as number)-0.055,(y as number)+0.02],[(x as number)-0.03,(y as number)-0.025],[(x as number)+0.01,(y as number)-0.035],[(x as number)+0.05,(y as number)-0.015],[(x as number)+0.06,(y as number)+0.02]],c as string,'none',0,0.8)));
 }
 if(/reed|wild grasses|grasses/i.test(prompt)){
  fore.push(...d.reedClump('Staged foreground / Reeds left',0.045,1.02,0.28-seed*0.01,'#e86a5a','#b03040',3+seed,22));
  fore.push(...d.reedClump('Staged foreground / Reeds right',0.945,1.02,0.30-seed*0.012,'#e86a5a','#b03040',7+seed,24));
  fore.push(...d.reedClump('Staged foreground / Reeds centre',0.74,1.03,0.17,'#d94f52','#9e2f45',13+seed,14));
 }
 // Reflections are drawn in the water layer above, never in the
 // foreground layer: land/banks drawn later cover any ripple that
 // would otherwise sit on land.
 if(/pine|evergreen/i.test(prompt)){
  fore.push(...d.pine('Staged foreground / Pine right framing',1.03,0.86,0.62,'#162c3f','#33566e'));
  fore.push(...d.pine('Staged foreground / Pine left framing',-0.015,0.88,0.52,'#162c3f','#33566e'));
 }
 // Surface detail density (general): large flat masses get quiet
 // texture marks in their own tone family — cloud inner lobes, ridge
 // slope strokes, water sparkle, foliage dabs — so no area reads as
 // one plain empty shape. Marks stay inside their surface.
 const tex:VectorPath[]=[];
 // No inner cloud ovals/lobes: cumulus is one clean mass.
 // Visible atmosphere/framing (general, from prompt words): sunset
 // halo ring, cropped evergreen framing branches, glowing-window
 // light spill on the bank, distant birds in an open sky.
 if(/halo|ring around/i.test(prompt)&&has('sun'))
  tex.push({...d.ellipse('Staged sky / Sun halo ring',0.262,0.285,0.115,0.172,'none','#f9e3b8',0.012)});
 if(/branches|framing|foreground/i.test(prompt)){
  tex.push(...d.pine('Staged foreground / Framing pine top right',1.07,0.42,0.52,'#162c3f','#33566e'));
 }
 if(/birds/i.test(prompt))
  [[0.42,0.2],[0.48,0.17],[0.54,0.22]].forEach(([x,y],i)=>
   tex.push(d.taper('Staged sky / Distant bird '+(i+1),[[x!-0.02,y!],[x!-0.007,y!-0.012],[x!,y!],[x!+0.007,y!-0.012],[x!+0.02,y!]],[0.0015,0.003,0.002,0.003,0.0015],'#22344d')));
 // Big atmosphere round (general): chimney smoke curls, bridge deck
 // lamps, sun reflection column, lit stepping path to the houses.
 if(has('house')&&/smoke/i.test(prompt))[[0.69,0.525],[0.795,0.485]].forEach(([x,y],i)=>{
  tex.push(d.blob('Staged mid / Chimney smoke '+(i+1),[[x!-0.008,y!],[x!+0.012,y!-0.03],[x!+0.04,y!-0.04],[x!+0.05,y!-0.065],[x!+0.025,y!-0.075],[x!,y!-0.05]],'#e8e2d4'));
  tex.push(d.blob('Staged mid / Chimney smoke wisp '+(i+1),[[x!+0.03,y!-0.07],[x!+0.06,y!-0.085],[x!+0.08,y!-0.11],[x!+0.055,y!-0.12],[x!+0.035,y!-0.1]],'#f2ecdc'));});
 if(has('bridge')&&/lamp|lantern/i.test(prompt))[0.2,0.32,0.44,0.56].forEach((x,i)=>
  tex.push(d.ellipse('Staged mid / Bridge lamp '+(i+1),x,0.565,0.008,0.012,'#f7c948')));
 if(/reflection|reflect/i.test(prompt)&&has('sun'))
  tex.push(...d.reflection('Staged foreground / Sun reflection column',0.262,0.74,0.2,'#f9e3b8',6,23));
 // Prompt-named reflections are complete: trees and sky reflect too,
 // as dark elongated streaks under the forest edges.
 if(/reflection|reflect/i.test(prompt)&&/pine|evergreen|tree/i.test(prompt)){
  tex.push(...d.reflection('Staged foreground / Tree reflection left',0.07,0.745,0.075,'#2c5a66',5,31));
  tex.push(...d.reflection('Staged foreground / Tree reflection right',0.9,0.72,0.09,'#2c5a66',5,37));
 }
 // Glowing windows spill warm light onto the bank below the houses.
 if(has('house')&&/glowing|golden|amber/i.test(prompt))
  [[0.76,0.695],[0.845,0.685],[0.905,0.665]].forEach(([x,y],i)=>
   tex.push({...d.ellipse('Staged mid / Window glow spill '+(i+1),x!,y!,0.026,0.009,'#f7c948'),appearance:{opacity:0.18}}));
 // Subtle vintage print texture when the prompt asks for it: sparse
 // deterministic grain over the whole poster, quiet at reading size.
 if(/vintage|print texture|(?:print|film) grain|grain texture/i.test(prompt)){ // round 19: bare 'grain' is the silo, not print grain
  for(let i=0;i<70;i++){const gx=((i*137)%97)/97,gy=((i*89)%93)/93;
   tex.push({...d.ellipse('Staged texture / Print grain '+(i+1),gx,gy,0.0016,0.0016,i%2?'#fff3dc':'#22344d'),appearance:{opacity:0.16}});}
 }
 if(tex.length)add(tex,'stage-texture','Staged surface texture');
 if(fore.length)add(fore,'stage-detail','Staged foreground detail');
 if(commands.length>MAX_VECTOR_PATHS)throw Error(`This staged scene exceeds the current ${MAX_VECTOR_PATHS} editable path limit; no detail was discarded.`);
 // Round 24: nineteen counted copies in a long scene pass the
 // document's twenty-group limit — overflow copies share one
 // group, as in composeScene.
 const mergedGroups=groups.length>20?[...groups.slice(0,19),{id:'stage-more',name:'More subjects',members:groups.slice(19).flatMap(g=>g.members)}]:groups;
 return {version:1,title:'Staged vector scene',description:prompt.trim().slice(0,500),commands,groups:mergedGroups,requirements:{parts:parts.slice(0,20)}};
}
export function planVectorPrompt(prompt:string,plan?:VectorCompositionPlan|null,seed=0):VectorDrawingDirection{
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>4000)throw Error('Enter an illustration prompt of up to 4000 characters.');
 // New composition path: explicit parts and relative constraints, not an
 // alias lookup. Ordinary existing subject/accessory prompts are unchanged.
 const structural=requestsOpenVectorComposition(prompt);
 if(structural){
  const open=planOpenVectorComposition(prompt);
  if(open.ok)return open.direction;
  // Never silently draw only a familiar subpart of an explicit blueprint.
  throw Error(open.reason);
 }
 // A manual square VectorForge document must respect the requested
 // aspect frame; the PulseCut scene producer already receives its
 // actual canvas ratio separately. Plan in the target aspect first
 // (including a physically circular sun), then fit all native paths
 // and their handles into the corresponding centered document band.
 const match=prompt.match(/aspect ratio\s*(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)/i);
 const requestedAspect=match?Number(match[1])/Number(match[2]):1;
 const aspect=Number.isFinite(requestedAspect)&&requestedAspect>.2&&requestedAspect<5?requestedAspect:1;
 // A crowded multi-subject narrative must not be replaced by a scenery-only
 // planner that does not draw its named subjects. Preserve the established staged path.
 const stagedForCoverage=prompt.length>200?extractStagedSubjects(prompt):[];
 const scenerySubjects=new Set(['sky','land','river','sea','lake','mountain','sun','cloud','bridge','house','tree','plant','rock','boat','lighthouse','wave','hut','farm']);
 const hasManyExplicitNonScenery=stagedForCoverage.filter(e=>!scenerySubjects.has(e.subject)).length>=3;
 const natural=hasManyExplicitNonScenery?null:planNaturalLandscape(prompt,aspect);
 if(natural){
   if(natural.fidelity.status==='partial')throw Error('Natural scene incomplete: '+natural.fidelity.issues.join('; '));
   if(Math.abs(aspect-1)<.01)return natural.direction;
   const sx=Math.min(1,aspect),sy=Math.min(1,1/aspect),ox=500*(1-sx),oy=500*(1-sy);
   const x=(n:number)=>ox+n*sx,y=(n:number)=>oy+n*sy;
   const node=(n:VectorNode):VectorNode=>({...n,x:x(n.x),y:y(n.y),...(n.in?{in:[x(n.in[0]),y(n.in[1])] as [number,number]}:{}),...(n.out?{out:[x(n.out[0]),y(n.out[1])] as [number,number]}:{})});
   const commands=natural.direction.commands.map(command=>command.kind==='path'?{...command,path:{...command.path,nodes:command.path.nodes.map(node),...(command.path.contours?{contours:command.path.contours.map(c=>c.map(node))}:{}),width:command.path.width*Math.min(sx,sy)}}:command);
   return {...natural.direction,commands};
 }
 // Detailed natural-language prompt: the engine itself extracts the
 // recognized subjects (in prompt order, deduped, max 9) with their
 // clause for colour/style words, and composes them. Style/composition
 // prose with no subject is not an object and is never substituted.
 const clauses=prompt.split(/[.;\n।]|\s+(?:and|with|among|between)\s+|,/i).map(c=>c.trim()).filter(Boolean);
 if(prompt.length>200){
  const found:{subject:string;clause:string;at:number;len:number}[]=[];
  const plural:Record<string,RegExp>={tree:/\b(trees|pine trees|evergreen trees)\b/i};
  for(const [subject,pattern] of Object.entries(synonyms)){
   if(subject==='fish'&&/fish in (its|the) pouch/i.test(prompt))continue;
   const m=prompt.match(pattern)??(plural[subject]?prompt.match(plural[subject]):null);
   if(!m||m.index===undefined)continue;
   const clause=clauses.find(c=>pattern.test(c))??subject;
   found.push({subject,clause,at:m.index,len:m[0].length});
  }
  // Round 6: brain subjects in a long detailed prompt are recognised
  // and composed (previously only 105 synonyms were searched and a
  // gorilla/toucan/scooter in the prose was silently dropped).
  for(const hit of vectorForgeBrainSubjectMatches(prompt)){
   const clause=clauses.find(c=>c.toLowerCase().includes(hit.subject))??hit.subject;
   found.push({subject:hit.subject,clause,at:hit.at,len:hit.len});
  }
  // Round 9: BN/HI long prompt — subject words in Bengali/Hindi
  // stage the same way (previously only the producer read them).
  for(const hit of bnHiSubjectMatches(prompt)){
   const clause=clauses.find(c=>{const i=prompt.indexOf(c);return hit.at>=i&&hit.at<i+c.length;})??hit.subject;
   found.push({subject:hit.subject,clause,at:hit.at,len:hit.len});
  }
  found.sort((a,b)=>b.len-a.len||a.at-b.at);
  const deduped:typeof found=[];
  for(const hit of found){
   if(deduped.some(k=>hit.at<k.at+k.len&&k.at<hit.at+hit.len))continue;
   if(deduped.some(k=>k.subject===hit.subject))continue;
   deduped.push(hit);
  }
  deduped.sort((a,b)=>a.at-b.at);
  const picked=deduped.slice(0,27); // round 32: twenty-seven subjects stage together (twenty-four mixed groups too)
  if(picked.length>=3&&(/\b(landscape|scene|composition|background|foreground|poster|illustration)\b/i.test(prompt)||/দৃশ্য|পোস্টার|পটভূমি|সামনে|ইলাস্ট্রেশন|दृश्य|पोस्टर|पृष्ठभूमि|सामने|इलस्ट्रेशन/.test(prompt))){
   const staged=composeStagedScene(prompt,plan,seed);
   if(staged)return staged;
  }
  // Count inside long prose (round 7): "two gorillas ..." in a
  // detailed prompt draws two, never silently one.
  const countBefore=(f:{subject:string;at:number})=>{
   const before=prompt.slice(Math.max(0,f.at-34),f.at);
   const m=before.match(/\b(twenty-eight|twenty eight|twenty-seven|twenty seven|twenty-six|twenty six|twenty-five|twenty five|twenty-four|twenty four|twenty-three|twenty three|twenty-two|twenty two|twenty-one|twenty one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|pair of)\s+(?:[\w-]+\s+){0,3}?$/i);
   return m?(m[1].toLowerCase()==='pair of'?2:{'twenty-eight':28,'twenty eight':28,'twenty-seven':27,'twenty seven':27,'twenty-six':26,'twenty six':26,'twenty-five':25,'twenty five':25,'twenty-four':24,'twenty four':24,'twenty-three':23,'twenty three':23,'twenty-two':22,'twenty two':22,'twenty-one':21,'twenty one':21,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20}[m[1].toLowerCase() as 'twenty-eight'|'twenty eight'|'twenty-seven'|'twenty seven'|'twenty-six'|'twenty six'|'twenty-five'|'twenty five'|'twenty-four'|'twenty four'|'twenty-three'|'twenty three'|'twenty-two'|'twenty two'|'twenty-one'|'twenty one'|'two'|'three'|'four'|'five'|'six'|'seven'|'eight'|'nine'|'ten'|'eleven'|'twelve'|'thirteen'|'fourteen'|'fifteen'|'sixteen'|'seventeen'|'eighteen'|'nineteen'|'twenty']):1;
  };
  if(picked.length>=2){
   const directions=picked.flatMap(f=>{const d=planClauseSubject(f.clause,f.subject,false);return d?Array.from({length:countBefore(f)},()=>d):[];});
   if(directions.length<2)throw Error('Detailed prompt needs at least two supported subjects.');
   return composeScene(prompt,directions,'grid');
  }
  if(picked.length===1){
   // One recognised subject inside long prose: draw that subject
   // (its clause first, so colour/pose words survive) instead of
   // failing the whole detailed prompt.
   const only=planClauseSubject(picked[0].clause,picked[0].subject,false);
   if(only){
    const n=countBefore(picked[0]);
    return n>1?composeScene(prompt,Array.from({length:n},()=>only),'side by side',n===3):only;
   }
  }
 }
 // Count words (round 6): "two elephants" in a single prompt.
 const counted=planCountedVectorPrompt(prompt)??planBnHiCountedVectorPrompt(prompt);
 if(counted)return counted;
 // Mixed counts (round 7): "two red elephants and three scooters".
 const mixed=planMixedCountedVectorPrompt(prompt)??planMixedBnHiCountedVectorPrompt(prompt);
 if(mixed)return mixed;
 // Round 12: one BN/HI subject with pose/accessories/colours
 // ("লাল বো, নীল চশমা আর সবুজ স্কার্ফ পরা গরিলা") draws that
 // subject — previously only counted/long BN/HI prompts worked
 // and a single Bengali subject errored as non-English.
 if(/[\u0980-\u09ff\u0900-\u097f]/u.test(prompt)){
  const subjects=bnHiSubjectsIn(prompt);
  if(subjects.size===1){const single=planBnHiSingle(prompt.trim());if(single)return single;}
 }
 // Three/four grouped objects (main): split only when every segment is a
 // recognized subject; otherwise retain single-object parsing below.
 const segments=prompt.split(/\s+(?:and|next to)\s+|\s*,\s*(?:and\s+)?/i).map(s=>s.trim()).filter(Boolean);
 const subjectSegments=segments.filter(segment=>Object.values(synonyms).some(pattern=>pattern.test(segment))||vectorForgeBrainKnows(segment));
 if(segments.length>=3&&subjectSegments.length>=2){
  if(segments.length>8)throw Error('Offline scene planner supports up to eight objects; no objects were discarded.');
  // Do not fall back to a partial scene if one requested object is unsupported.
  const directions=segments.map(segment=>planCountedVectorPrompt(segment)??planSingleVectorPrompt(segment));
  if(directions.reduce((n,d)=>n+d.commands.length,0)<=MAX_VECTOR_PATHS)
   return composeScene(prompt,directions,'grid');
  // Feature detail layers would bust the 128-path budget at four objects:
  // re-plan without decorative detail layers only; every composer path,
  // part color and geometry directive is preserved. Single-object and
  // fitting scenes always keep full detail.
  return composeScene(prompt,segments.map(segment=>planCountedVectorPrompt(segment,false)??planSingleVectorPrompt(segment,false)),'grid');
 }
 // Parse relations only when both sides independently conform to the subject grammar.
 // Ordinary phrases such as "lens and shutter" keep their original single-object meaning.
 for(const match of prompt.matchAll(/\s+(to the left of|to the right of|left of|right of|above|below|next to|and)\s+/gi)){
  const start=match.index!,end=start+match[0].length;
  let first:VectorDrawingDirection,second:VectorDrawingDirection;
  try{first=planCountedVectorPrompt(prompt.slice(0,start))??planSingleVectorPrompt(prompt.slice(0,start));second=planCountedVectorPrompt(prompt.slice(end))??planSingleVectorPrompt(prompt.slice(end));}
  catch{continue;}
  return composeScene(prompt,[first,second],match[1].toLowerCase());
 }
 return planSingleVectorPrompt(prompt);
}
// Both the editor and future PulseCut's offline director can call this without supplying
// coordinates, SVG or hand-authored drawing commands at inference time.
export function generateOfflineVectorFromPrompt(prompt:string,plan?:VectorCompositionPlan|null){
 // Self-critique/retry: compose up to 3 variants, keep the best judged
 // scene. Deterministic, runs with or without a local model.
 let best=compileVectorForgeDirection(planVectorPrompt(prompt,plan,0));
 let bestScore=critiqueVectorScene(best.graphic).score;
 for(let variant=1;variant<3&&bestScore<92;variant++){
  try{const candidate=compileVectorForgeDirection(planVectorPrompt(prompt,plan,variant));
   const score=critiqueVectorScene(candidate.graphic).score;
   if(score>bestScore){best=candidate;bestScore=score;}}catch{/* keep best */}
 }
 return best;
}

/** ---- Phase 3: staged scene composition (background + composed subjects) ----
 * A scene is a composition of independently directed graphics: one background
 * plus 1–4 subjects, each within the existing 128-path editable budget, each
 * part addressable/animatable. The engine composes, varies and quality-checks
 * by itself from a single prompt/caption — no human help at generation time. */
export type VectorSceneVariant='day'|'night'|'sunset'|'monsoon'|'festive'|'minimal';
export type VectorBackgroundKind='sky'|'sea'|'city'|'night'|'field'|'space'|'studio';
export interface VectorSceneSlot{x:number;y:number;width:number;height:number}
export interface VectorSceneSubjectPlan{subject:string;prompt:string;direction:VectorDrawingDirection;slot:VectorSceneSlot;zIndex:number;zone:'sky'|'main'|'water'}
export type VectorStagingVariant='balanced'|'scale-contrast'|'text-space'|'thirds';
export interface VectorScenePlan{
 variant:VectorSceneVariant;
 staging:VectorStagingVariant;
 background:{kind:VectorBackgroundKind;direction:VectorDrawingDirection};
 subjects:VectorSceneSubjectPlan[];
}
const variantSky:Record<VectorSceneVariant,[string,string,string]>={ // sky top, sky bottom, celestial — original bright palette (Phase 7 restore)
 day:['#9fd3ec','#eef7ee','#f0bd45'],night:['#101c33','#2c4066','#f2ecd8'],
 sunset:['#5d689e','#e8905a','#ffd9a0'],monsoon:['#6d8798','#c3d2d8','#d8e2e6'],
 festive:['#8fd0ee','#fdf3d8','#f0bd45'],minimal:['#e6e1d4','#f7f4ec','#d9c9a8']};
export function planVectorBackground(kind:VectorBackgroundKind,variant:VectorSceneVariant,options:{celestial?:boolean}={}):VectorDrawingDirection{
 const v:VectorSceneVariant=kind==='night'?'night':kind==='space'&&(variant==='day'||variant==='minimal')?'night':variant;
 const [top,bottom,celestial]=variantSky[v];
 const brief:Brief={subject:'sun',accent:palette(celestial),partColors:[],geometry:{},shadow:false,modern:false,prompt:kind+' background'};
 const d=new Drawing(brief),dark=v==='night'||kind==='space';
 const graded=gradedPalette(v);
 const pal={...toScenePalette(graded),skyTop:v==='day'?top:graded.sky[1],skyGlow:graded.sky[2],hillFar:graded.land[1]};
 const cloudFill=pal.cloud;
 const landScene=kind==='field'||kind==='sky'||kind==='night';
 if(landScene){
  // Designed depth (2026-12-22 improve): sky value steps as large
  // asymmetric shapes, distant ridge with a focal dip, scalloped
  // tree-line hill, bowl ground — no broad flat bands, no stripes.
  // Colours come from the richer graded palette for this variant.
  for(const layer of sceneDepthPaths(pal,{focalX:560,horizonY:656})){
   const name=layer.name==='sky'?'Background sky'
    :layer.name.startsWith('sky-')?'Background sky / '+layer.name.slice(4)
    :'Background land / '+layer.name;
   d.addPath({...layer,name,pathId:'bg-'+layer.name});
  }
 }else{
  d.box('bg-sky','Background sky',0,0,1000,1000,0,top);
  if(kind!=='space'&&kind!=='studio'){
   d.path('bg-sky-light-1','Background sky / light 1',horizonNodes(400,12,0.4),mix(top,pal.skyGlow,.22));
   d.path('bg-sky-light-2','Background sky / light 2',horizonNodes(560,10,2.6),mix(top,pal.skyGlow,.45));
  }
 }
 if(kind==='space'){
  [[180,180,26],[420,120,20],[700,220,30],[860,120,18]].forEach(([x,y,r],i)=>
   d.poly('bg-star-'+i,'Background stars / '+(i+1),[[x,y-r],[x+r*.24,y-r*.24],[x+r,y],[x+r*.24,y+r*.24],[x,y+r],[x-r*.24,y+r*.24],[x-r,y],[x-r*.24,y-r*.24]],'#ffffff',{appearance:{opacity:.9}}));
  d.oval('bg-nebula-1','Background sky / nebula 1',120,300,380,180,'#5a4a8c',{appearance:{opacity:.35}});
  d.oval('bg-nebula-2','Background sky / nebula 2',560,180,360,160,'#2c6a8c',{appearance:{opacity:.3}});
  d.path('bg-planet','Background land / planet',[{x:60,y:1000},{x:60,y:880,out:[320,800]},{x:680,y:880,in:[500,820],out:[830,830]},{x:940,y:900,in:[900,870]},{x:940,y:1000}],'#3d6a9c',{gradient:grad('#7fb2d8','#2c4f78',95)});
  d.path('bg-planet-glow','Background land / planet glow',[{x:60,y:884,out:[320,804]},{x:680,y:884,in:[500,824],out:[830,834]},{x:940,y:904,in:[900,874],out:[820,884]},{x:500,y:884,in:[700,856],out:[300,856]},{x:120,y:900,in:[90,892]}],'#bfe6ff',{appearance:{opacity:.5}});
 }else if(kind==='studio'){
  d.box('bg-wall-panel-1','Background land / wall panel left',64,120,360,560,10,'#fdf6e3',{appearance:{opacity:.75}});
  d.box('bg-wall-panel-2','Background land / wall panel right',576,120,360,560,10,'#e8f3f8',{appearance:{opacity:.7}});
  // Poster detail so the studio wall reads as a place, not a blank board.
  d.box('bg-poster','Background land / wall poster',104,176,280,360,12,'#ffffff',{gradient:grad('#ffffff','#e8f3f8',100)});
  d.box('bg-poster-head','Background land / poster header',104,176,280,54,12,'#2e8f86',{gradient:grad('#57b8ac','#1f6f66',90)});
  [0,1,2,3].forEach(i=>d.box('bg-poster-bar-'+i,'Background land / poster bar '+(i+1),140+i*58,470-[70,120,95,165][i],36,[70,120,95,165][i],8,['#e2703a','#f0bd45','#2e8f86','#4379c8'][i]));
  d.stroke('bg-poster-axis','Background land / poster axis',[{x:128,y:486},{x:360,y:486}],'#8a97a3',5);
  d.box('bg-poster-cross-v','Background land / poster cross vertical',226,196,18,34,5,'#ffffff');
  d.box('bg-poster-cross-h','Background land / poster cross horizontal',218,204,34,18,5,'#ffffff');
  d.box('bg-window','Background land / window light',648,150,240,360,8,'#dff2fc',{gradient:grad('#ffffff','#a8d8f0',100),appearance:{opacity:.95}});
  d.box('bg-window-bar-v','Background land / window mullion vertical',758,150,10,360,3,'#7d97ab',{appearance:{opacity:.8}});
  d.box('bg-window-bar-h','Background land / window mullion horizontal',648,322,240,10,3,'#7d97ab',{appearance:{opacity:.8}});
  d.path('bg-floor','Background land / studio floor',[{x:0,y:1000},{x:0,y:716},{x:1000,y:716},{x:1000,y:1000}],'#c9a878',{gradient:grad('#e8d0a8','#a87f52',95)});
  d.box('bg-floor-line','Background land / floor shadow line',0,710,1000,10,4,'#8a6a44',{appearance:{opacity:.5}});
  d.box('bg-shelf','Background land / shelf',84,470,300,14,5,'#a87f52',{appearance:{opacity:.85}});
 }else{
  if(options.celestial===false){
   // The celestial body is a staged subject; do not draw a second one.
  }else if(dark){
   d.oval('bg-moon','Background celestial / moon',742,96,128,128,celestial,{gradient:grad('#ffffff',celestial,120)});
   d.oval('bg-moon-shade','Background celestial / moon shade',782,84,112,112,top,{appearance:{opacity:.85}});
   [[150,140,22],[330,90,16],[540,160,19],[880,300,15]].forEach(([x,y,r],i)=>
    d.poly('bg-star-'+i,'Background stars / '+(i+1),[[x,y-r],[x+r*.24,y-r*.24],[x+r,y],[x+r*.24,y+r*.24],[x,y+r],[x-r*.24,y+r*.24],[x-r,y],[x-r*.24,y-r*.24]],'#ffffff',{appearance:{opacity:.9}}));
  }else{
   d.oval('bg-sun-glow','Background celestial / glow',764,114,168,168,celestial,{appearance:{opacity:.28}});
   d.oval('bg-sun','Background celestial / sun',796,146,104,104,celestial,{gradient:{kind:'radial',centerX:38,centerY:34,radius:88,stops:[{offset:0,color:'#fff7d6'},{offset:.55,color:celestial},{offset:1,color:mix(celestial,'#c96a2c',.45)}]}});
  }
  // One designed cloud family (matched lobe rhythm, shared baseline) at
  // two scales/depths — far cloud in the far tone, near cloud lit cream.
  d.path('bg-cloud-2','Background clouds / 2',designedCloudNodes(452,188,262,112,true),pal.cloudFar,{appearance:{opacity:.9}});
  d.path('bg-cloud-1','Background clouds / 1',designedCloudNodes(76,84,348,152),cloudFill);
  if(kind==='sea'){
   d.path('bg-sea','Background water / sea',[{x:0,y:1000},{x:0,y:640,out:[240,600]},{x:520,y:636,in:[380,668],out:[700,600]},{x:1000,y:640,in:[880,668]},{x:1000,y:1000}],dark?'#1d3d5c':'#3d7ca8',{gradient:grad(dark?'#2c587e':'#7fb8d8',dark?'#122a44':'#2c5f84',95)});
   d.path('bg-sea-foam','Background water / foam',[{x:0,y:652,out:[240,612]},{x:520,y:648,in:[380,680],out:[700,612]},{x:1000,y:652,in:[880,680],out:[820,686]},{x:560,y:682,in:[740,700],out:[380,660]},{x:140,y:690,in:[260,700],out:[60,676]}],'#eef8fd',{appearance:{opacity:.85}});
   d.box('bg-sea-glint','Background water / glint',700,720,190,16,8,'#ffffff',{appearance:{opacity:.4}});
  }else if(kind==='city'){
   const sil=dark?'#1a2a44':'#5d7a94',sil2=dark?'#24365c':'#7d97ad';
   d.poly('bg-city-back','Background city / back skyline',[[0,1000],[0,560],[90,560],[90,470],[190,470],[190,600],[300,600],[300,430],[410,430],[410,580],[530,580],[530,460],[640,460],[640,610],[760,610],[760,480],[870,480],[870,590],[1000,590],[1000,1000]],sil2,{gradient:grad(sil2,sil,95),appearance:{opacity:.8}});
   d.poly('bg-city-front','Background city / front skyline',[[0,1000],[0,700],[130,700],[130,610],[260,610],[260,730],[420,730],[420,630],[580,630],[580,740],[730,740],[730,640],[870,640],[870,720],[1000,720],[1000,1000]],sil,{gradient:grad(sil,mix(sil,'#0e1a2c',.5),95)});
   [[70,760],[330,790],[660,800],[920,780]].forEach(([x,y],i)=>d.box('bg-window-'+i,'Background city / lit window '+(i+1),x,y,30,40,5,dark?'#ffe9a8':'#fdf3dc',{appearance:{opacity:.9}}));
   d.box('bg-street','Background land / street',0,940,1000,60,0,dark?'#141f33':'#46566a',{gradient:grad('#5d7186','#2c3a4a')});
  }else if(landScene){
   // Hills/ground already drawn as designed depth layers above.
  }else{
   d.path('bg-hill-back','Background land / back hill',horizonNodes(668,34,0.9),pal.hillFar);
   d.path('bg-ground','Background land / ground',horizonNodes(782,24,2.1),pal.ground);
  }
 }
 if(v==='monsoon'){
  [140,360,580,800].forEach((x,i)=>d.stroke('bg-rain-'+i,'Background rain / streak '+(i+1),[{x,y:250+i*36},{x:x-56,y:430+i*36}],'#cfe6f2',9));
 }else if(v==='festive'){
  d.stroke('bg-bunting-string','Background bunting / string',[{x:40,y:60,out:[320,150]},{x:520,y:150,in:[420,168],out:[720,150]},{x:960,y:60,in:[860,120]}],'#7a5233',6);
  const flagColors=['#c84b54','#e8a94e','#4d9161','#4379c8','#cf7299'];
  flagColors.forEach((c,i)=>{const x=150+i*170,y=104+Math.sin(i/4*Math.PI)*36;
   d.poly('bg-flag-'+i,'Background bunting / flag '+(i+1),[[x,y],[x+76,y+8],[x+38,y+76]],c,{gradient:grad('#ffffff',c,110)});});
 }
 // Scene depth layers: atmosphere and foreground detail (original look).
 if(kind==='studio'){
  d.box('bg-studio-light','Background depth / window light wash',560,120,440,640,0,'#fff2cc',{appearance:{opacity:.2}});
  d.oval('bg-studio-plinth','Background depth / plinth shadow',220,908,560,44,'#0c1e2a',{appearance:{opacity:.12}});
  d.stroke('bg-studio-edge','Background depth / floor edge',[{x:0,y:716},{x:1000,y:716}],'#8a6a44',4);
 }else if(kind!=='space'){
  // Third cloud of the same family, small and far — placed clear of the
  // others, never a mismatched puff overlapping behind a cloud.
  d.path('bg-cloud-3','Background clouds / 3',designedCloudNodes(118,248,168,76),pal.cloudFar,{appearance:{opacity:.75}});
  if(!dark){
   d.oval('bg-celestial-ring','Background celestial / glow ring',756,106,184,184,'none',{stroke:celestial,width:5,appearance:{opacity:.18}});
  }else{
   d.oval('bg-moon-halo','Background celestial / halo',716,70,180,180,'none',{stroke:celestial,width:5,appearance:{opacity:.2}});
  }
  if(!landScene)d.box('bg-haze','Background depth / horizon haze',0,540,1000,190,0,'#ffffff',{fill:'none',paintStack:[{kind:'gradient',gradient:{kind:'linear',angle:95,stops:[{offset:0,color:'#ffffff',opacity:0},{offset:.55,color:dark?'#8fb2d8':'#ffffff',opacity:dark?.14:.22},{offset:1,color:'#ffffff',opacity:0}]}}]});
  if(kind==='sea'){
   [180,460,720].forEach((x,i)=>d.stroke('bg-wave-line-'+i,'Background depth / wave line '+(i+1),[{x,y:846+i*44},{x:x+150,y:846+i*44}],'#ffffff',8));
  }else if(kind==='city'){
   [160,460,760].forEach((x,i)=>d.box('bg-road-mark-'+i,'Background depth / road marking '+(i+1),x,962,110,12,6,'#e8dcc0',{appearance:{opacity:.8}}));
  }else if(landScene){
   // Clustered, intent-placed ground detail (grass families, flower
   // clusters, stones, bushes, framing leaves) concentrated near the
   // subject baseline — never uniform scatter. Density kept moderate
   // so the whole scene stays inside the 128-path budget.
   const detail=groundDetail(groundDetailPalette(pal,{stone:'#8d9299',stoneDeep:'#6f767e'}),{x:0,y:700,width:1000,height:300},
    {subjectX:210,baselineY:928,density:.55,path:false,stones:false,wind:.35,lightX:826});
   const cap=dark?10:v==='festive'?15:17;
   const capped=detail.length<=cap?detail:detail.filter((_,i)=>i%Math.ceil(detail.length/cap)===0).slice(0,cap);
   capped.forEach((path,i)=>d.addPath({...path,
    name:path.name.replace('Ground detail','Background depth'),pathId:'bg-detail-'+i}));
  }else{
   [110,360,640,900].forEach((x,i)=>[-1,0,1].forEach((k,j)=>
    d.poly('bg-grass-'+i+'-'+j,'Background depth / foreground grass '+(i*3+j+1),
     [[x+k*14-7,1000],[x+k*26,1000-(58-Math.abs(k)*14)],[x+k*14+7,1000]],dark?'#2c4a3c':'#46684a')));
   [[180,952],[520,968],[860,950]].forEach(([x,y],i)=>d.oval('bg-flower-'+i,'Background depth / flower '+(i+1),x-13,y-13,26,26,i%2?'#e88aa8':'#f0c75e',{appearance:{opacity:.9}}));
  }
 }else{
  [[300,420,16],[560,300,13],[820,460,17],[140,560,12]].forEach(([x,y,r],i)=>
   d.poly('bg-star-extra-'+i,'Background stars / extra '+(i+1),[[x,y-r],[x+r*.24,y-r*.24],[x+r,y],[x+r*.24,y+r*.24],[x,y+r],[x-r*.24,y+r*.24],[x-r,y],[x-r*.24,y-r*.24]],'#ffffff',{appearance:{opacity:.85}}));
  d.poly('bg-rock-left','Background depth / foreground rock left',[[0,1000],[0,920],[120,884],[230,936],[260,1000]],'#1c2a44',{gradient:grad('#33465e','#101c30',95)});
  d.poly('bg-rock-right','Background depth / foreground rock right',[[1000,1000],[1000,906],[884,872],[770,928],[742,1000]],'#1c2a44',{gradient:grad('#33465e','#101c30',95)});
  d.oval('bg-planet-halo','Background depth / planet halo',120,796,760,150,'none',{stroke:'#7fb2d8',width:6,appearance:{opacity:.4}});
 }
 d.oval('bg-contact-shadow','Background depth / contact shadow',260,918,480,54,'#0c1e2a',{appearance:{opacity:.14}});
 // Phase 7: no grade wash / vignette / print grain over the scene — the
 // original bright look stays clean; variant colour lives in sky + subjects.
 applyGradingLayers(d);
 const parts:VectorGenerationContract['parts'][number][]=[{name:'Background sky',minPaths:1},...(kind==='space'||kind==='studio'||options.celestial===false?[]:[{name:'Background celestial',minPaths:1}])];
 if(kind==='space')parts.push({name:'Background stars',minPaths:3},{name:'Background land',minPaths:2});
 else if(kind==='studio'){
  parts.push({name:'Background land',minPaths:4});
 }else{
  parts.push({name:'Background clouds',minPaths:2});
  if(kind==='sea')parts.push({name:'Background water',minPaths:2});
  else if(kind==='city')parts.push({name:'Background city',minPaths:2});
  else parts.push({name:'Background land',minPaths:2});
  if(dark)parts.push({name:'Background stars',minPaths:3});
 }
 if(v==='monsoon')parts.push({name:'Background rain',minPaths:3});
 if(v==='festive')parts.push({name:'Background bunting',minPaths:4});
 parts.push({name:'Background depth',minPaths:3});
 return {version:1,title:'Scene background ('+kind+', '+v+')',description:kind+' background in '+v+' light',commands:d.commands,groups:layerGroups(d,parts),requirements:{parts}};
}
const rgbOf=(hex:string):[number,number,number]=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)) as [number,number,number];
const hexOf=(rgb:number[])=>'#'+rgb.map(n=>Math.max(0,Math.min(255,Math.round(n))).toString(16).padStart(2,'0')).join('');
export function variantColor(hex:string,variant:VectorSceneVariant):string{
 if(!/^#[\da-f]{6}$/i.test(hex)||variant==='day')return hex;
 const [r,g,b]=rgbOf(hex),grey=(r+g+b)/3;
 const desat=(n:number)=>grey+(n-grey)*.58,sat=(n:number)=>grey+(n-grey)*1.2;
 const toward=(target:string,n:number,base:number[])=>{const t=rgbOf(target);return hexOf(base.map((v,i)=>v*(1-n)+t[i]*n));};
 switch(variant){
  case 'night':return toward('#16233d',.38,[r,g,b].map(desat));
  case 'sunset':return toward('#e8905a',.05,[r*1.06,g*1.0,b*.94]);
  case 'monsoon':return toward('#5d7a84',.26,[r,g,b].map(desat));
  case 'festive':return hexOf([r,g,b].map(sat).map(n=>n*1.05));
  case 'minimal':return toward('#e8e4da',.52,[r,g,b].map(n=>grey+(n-grey)*.3));
 }
}
/** Recolour a whole graphic coherently for a scene variant. Deterministic;
 * geometry, names and layer identity are untouched. */
export function applyVectorSceneVariant(graphic:import('./vectorForge').VectorGraphic,variant:VectorSceneVariant):import('./vectorForge').VectorGraphic{
 if(variant==='day')return graphic;
 const c=(hex:string)=>variantColor(hex,variant);
 const paths=graphic.paths.map(path=>structuredClone(path));
 for(const path of paths){
  if(path.fill&&path.fill!=='none')path.fill=c(path.fill);
  if(path.stroke&&path.stroke!=='none')path.stroke=c(path.stroke);
  if(path.gradient){
   if('stops' in path.gradient)path.gradient.stops=path.gradient.stops.map(stop=>({...stop,color:c(stop.color)}));
   else{path.gradient.from=c(path.gradient.from);path.gradient.to=c(path.gradient.to);}
  }
  if(path.paintStack)path.paintStack=path.paintStack.map(layer=>
   layer.kind==='gradient'?{...layer,gradient:'stops' in layer.gradient?{...layer.gradient,stops:layer.gradient.stops.map(stop=>({...stop,color:c(stop.color)}))}:{...layer.gradient,from:c(layer.gradient.from),to:c(layer.gradient.to)}}
   :layer.kind==='pattern'?{...layer,pattern:{...layer.pattern,foreground:layer.pattern.foreground==='none'?'none':c(layer.pattern.foreground),background:layer.pattern.background==='none'?'none':c(layer.pattern.background)}}
   :layer.kind==='fill'?{...layer,color:c(layer.color)}
   :{...layer,stroke:c(layer.stroke)});
  if(path.shadow)path.shadow={...path.shadow,color:c(path.shadow.color)};
  if(path.glow)path.glow={...path.glow,color:c(path.glow.color)};
 }
 return {...graphic,paths};
}
const skySubjects=new Set(['sun','cloud','rain cloud','airplane','satellite','rocket','balloon','drone','eagle','bee']);
const waterSubjects=new Set(['boat','ocean wave','whale','fish','fishingboat','submarine','coral']);
const wideSubjects=new Set(['city skyline','mountain','bridge','train','factory','globe','farm','river','volcano','glacier','desert','dam','parliament','bazaar','crowd','ricepaddy','teagarden','flood','wildfire','earthquake','elephant','giraffe','whale','hospital','temple','pyramid']);
export const vectorSubjectZone=(subject:string):'sky'|'main'|'water'=>
 skySubjects.has(subject)?'sky':waterSubjects.has(subject)?'water':'main';
/** Automatic composition: background + subjects staged by zone with placement,
 * scale and z-order, then self-checked and repaired (slot shrink) in-engine. */
/** Round 16: crowded counted copies draw lighter — decorative
 * micro-detail (toes, fingers, cheeks, shines, fur strokes,
 * grass) drops first, far-side duplicates second, so eleven/
 * twelve copies fit the 300-path scene budget without losing
 * the subject's naming shapes. Single/few-subject scenes keep
 * full detail exactly as before. */
function lightenCrowdedDirection(dir:VectorDrawingDirection,tier:number):VectorDrawingDirection{
 const drop1=/\b(toe|finger|cheek|shine|inner ear|fur stroke|whisker|grass|flower|stitch|vent slat|fret|tuning peg|bowl rib|track dash|asphalt dash|lattice|roof pole)\b/i;
 const drop2=/^Far legs|Ground shadow|\b(nostril|ear fluff|spot|dash|streak|dust|bubble|weed|reed)\b/i;
 // Round 22: eighteen copies need one more quiet tier to stay
 // inside the 300-path scene budget (301 before).
 const drop3=/\b(belly|muzzle|brow|chin|jaw)\b/i;
 const drop4=/\b(shade|highlight|grain|claw|leaf|tread|slot)\b/i; // round 24: sixteen groups / thirty-two copies
 const drop5=/\b(crest|mouth|arc|streak)\b/i; // round 25: twenty-one copies fit the budget
 const drop6=/\b(rib|strata|weave|grain|slot|vent)\b/i; // round 26: eighteen mixed groups / thirty-six copies
 const drop7=/\b(rosette|spot|ring|stripe|band|peg|key|buzzer)\b/i; // round 27: nineteen mixed groups / thirty-eight copies
 const drop8=/\b(pad|paw|horn|tusk|fin|tooth|claw)\b/i; // round 30: split — tail/ear/eye/nose survive one tier longer
 const drop9=/\b(tail|ear|eye|nose)\b/i; // round 28: twenty mixed groups / forty copies (accessories never drop)
 const drop10=/\b(wheel|tyre|tire|window|glass|door|roof|chimney)\b/i; // round 30: vehicle parts before animal legs
 const drop11=/\b(leg|arm|hand|foot|wing|fin|beak|mane|shell)\b/i; // round 29: twenty-one mixed groups / forty-two copies
 const drop12=/\b(detail|pattern|markings|accent|windows|wheels)\b/i; // round 30: twenty-two mixed groups / forty-four copies (accessories never drop)
 const drop13=/\b(body|head|near legs|far legs|tail)\b/i; // round 31: twenty-three mixed groups / forty-six copies (accessories + naming head/body survive longest)
 const kept=dir.commands.filter(cmd=>{
  if(cmd.kind!=='path')return true;
  const name=cmd.path.name;
  if(drop1.test(name))return false;
  if(tier>=2&&drop2.test(name))return false;
  if(tier>=3&&drop3.test(name))return false;
  if(tier>=4&&drop4.test(name))return false;
   if(tier>=5&&drop5.test(name))return false;
   if(tier>=6&&drop6.test(name))return false;
   if(tier>=7&&drop7.test(name))return false;
   if(tier>=8&&drop8.test(name)&&!/accessory/i.test(name))return false;
   if(tier>=9&&drop9.test(name)&&!/accessory/i.test(name))return false;
   if(tier>=10&&drop10.test(name)&&!/accessory/i.test(name))return false;
   if(tier>=11&&drop11.test(name)&&!/accessory/i.test(name))return false;
   if(tier>=12&&drop12.test(name)&&!/accessory/i.test(name))return false;
   if(tier>=13&&drop13.test(name)&&!/accessory/i.test(name)&&!/^[^:]*: (Body|Head) \/ (body|head)$/i.test(name))return false;
  return true;
 });
 const keptIds=new Set(kept.flatMap(c=>c.kind==='path'&&c.path.pathId?[c.path.pathId]:[]));
 // Requirements follow the kept paths: a part whose decorative
 // paths dropped must not demand colours/minimums it no longer
 // paints (the contract rightly rejected that).
 const parts=(dir.requirements?.parts??[]).map(part=>{
  const colors=new Set<string>();let n=0;
  for(const cmd of kept){
   if(cmd.kind!=='path')continue;
   if(cmd.path.name!==part.name&&!cmd.path.name.startsWith(part.name+' / '))continue;
   n++;
   if(/^#[\da-f]{6}$/i.test(cmd.path.fill))colors.add(cmd.path.fill.toLowerCase());
   if(cmd.path.width>0&&/^#[\da-f]{6}$/i.test(cmd.path.stroke))colors.add(cmd.path.stroke.toLowerCase());
  }
  return {...part,minPaths:Math.min(part.minPaths??1,Math.max(1,n)),colors:[...colors].slice(0,8)};
 }).filter(part=>part.colors.length);
 const directedParts=(dir.parts??[]).filter(part=>kept.some(c=>c.kind==='path'&&(c.path.name===part.name||c.path.name.startsWith(part.name+' / '))));
 return {...dir,commands:kept,requirements:{parts},parts:directedParts,
  ...(dir.groups?{groups:dir.groups.map(g=>({...g,members:g.members.filter(id=>keptIds.has(id))}))}:{})};
}
export function composeVectorScenePlan(input:{
 subjects:{subject:string;prompt:string;slot?:VectorSceneSlot;zIndex?:number}[];
 background:VectorBackgroundKind;variant:VectorSceneVariant;
 staging?:VectorStagingVariant;
}):VectorScenePlan{
 const staging=input.staging??'balanced';
 const subjects=input.subjects.slice(0,28); // round 32: stage holds twenty-eight counted copies
 if(!subjects.length)throw Error('A scene needs at least one supported subject.');
 const lightenTier=subjects.length>=27?10:subjects.length>=25?9:subjects.length>=24?8:subjects.length>=24?7:subjects.length>=23?6:subjects.length>=21?5:subjects.length>=18?3:subjects.length>=11?2:subjects.length>=8?1:0; // round 26: twenty-two copies
 const plans:VectorSceneSubjectPlan[]=subjects.map((entry,index)=>{
  const zone=vectorSubjectZone(entry.subject);
  const direction=planSingleVectorPrompt(entry.prompt);
  return {subject:entry.subject,prompt:entry.prompt,direction:lightenTier?lightenCrowdedDirection(direction,lightenTier):direction,
   slot:entry.slot??{x:0,y:0,width:40,height:40},zIndex:entry.zIndex??10+index,zone};
 });
 const unplaced=plans.filter(p=>!input.subjects[plans.indexOf(p)]?.slot);
 const sky=unplaced.filter(p=>p.zone==='sky'),main=unplaced.filter(p=>p.zone!=='sky');
 const placeRow=(row:VectorSceneSubjectPlan[],baseline:number,maxHeight:number)=>{
  if(!row.length)return;
  // Original baseline staging, polished: subjects stand in a balanced row
  // on the ground line, centred as a group, a touch larger and clearer than
  // Phase 3, with a whisper of depth (alternate subjects slightly smaller
  // and higher) — never the Phase 6 frame-filling crop.
  const weights=row.map(p=>wideSubjects.has(p.subject)?1.3:p.subject==='person'?0.8:1);
  const total=weights.reduce((n,w)=>n+w,0),gap=1.5,usable=97-gap*(row.length-1);
  const widths=row.map((plan,i)=>{
   const depth=row.length>2&&i%2===0?0.94:1;
   return Math.min(maxHeight*depth,usable*weights[i]/total*1.18*depth);
  });
  const rowWidth=widths.reduce((n,w)=>n+w,0)+gap*(row.length-1);
  let x=Math.max(1.5,(100-rowWidth)/2);
  row.forEach((plan,i)=>{
   const width=widths[i],depth=row.length>2&&i%2===0?0.94:1;
   const base=baseline-(depth<1?2.5:0);
   plan.slot={x:Number(Math.max(0,Math.min(100-width,x)).toFixed(2)),
    y:Number(Math.max(0,base-width).toFixed(2)),width:Number(width.toFixed(2)),height:Number(width.toFixed(2))};
   x+=width+gap;
  });
 };
 if(sky.length&&main.length){placeRow(sky,42,42);placeRow(main,98,64);}
 else if(sky.length)placeRow(sky,76,68);
 else if(main.length>6){
  // Round 15: seven-plus counted copies stand in two rows
  // (back row higher/smaller) instead of one unreadable strip.
  const backCount=Math.ceil(main.length/2);
  placeRow(main.slice(0,backCount),72,44);
  placeRow(main.slice(backCount),98,48);
 }
 else placeRow(main,98,70);
 // Phase 8 design principles (own identity): staging variants PulseCut can
 // direct. Balanced = approved original row. Scale-contrast = oversized
 // cropped foreground hero + small mid figure(s). Text-space reserves the
 // top of frame for a speech bubble/title. Thirds puts the hero on a
 // rule-of-thirds intersection with supporting subjects opposite.
 if(staging==='scale-contrast'&&main.length){
  const hero=main[0];
  hero.slot={x:-14,y:16,width:82,height:82};hero.zIndex=30;
  main.slice(1).forEach((plan,i)=>{const w=30-i*4;plan.slot={x:64+i*4,y:98-w,width:w,height:w};plan.zIndex=12+i;});
  sky.forEach((plan,i)=>{plan.slot={x:62+i*20,y:4,width:26,height:26};});
 }else if(staging==='text-space'){
  const row=[...sky,...main];
  row.forEach((plan,i)=>{const w=Math.min(46,88/row.length);const total=w*row.length+2*(row.length-1);
   plan.slot={x:(100-total)/2+i*(w+2),y:98-w,width:w,height:w};});
 }else if(staging==='thirds'&&main.length){
  const hero=main[0];hero.slot={x:2,y:34,width:62,height:62};hero.zIndex=20;
  main.slice(1).forEach((plan,i)=>{const w=34-i*5;plan.slot={x:66,y:64-w+i*8,width:w,height:w};});
  sky.forEach((plan,i)=>{plan.slot={x:70+i*16,y:6,width:24,height:24};});
 }
 // Self-repair: shrink slots until pairwise overlap is sane (max 3 passes).
 for(let pass=0;pass<3;pass++){
  let worst=0;
  for(let i=0;i<plans.length;i++)for(let j=i+1;j<plans.length;j++){
   const a=plans[i].slot,b=plans[j].slot;
   const ox=Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x));
   const oy=Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));
   worst=Math.max(worst,(ox*oy)/Math.min(a.width*a.height,b.width*b.height));
  }
  if(worst<=0.45)break; // original overlap bar: subjects stay clearly separated
  for(const plan of plans){
   const cx=plan.slot.x+plan.slot.width/2,bottom=plan.slot.y+plan.slot.height;
   plan.slot.width=Number((plan.slot.width*.88).toFixed(2));
   plan.slot.height=Number((plan.slot.height*.94).toFixed(2));
   plan.slot.x=Number((cx-plan.slot.width/2).toFixed(2));
   plan.slot.y=Number((bottom-plan.slot.height).toFixed(2));
  }
 }
 return {variant:input.variant,staging,background:{kind:input.background,direction:planVectorBackground(input.background,input.variant,{celestial:!subjects.some(entry=>entry.subject==='sun')})},subjects:plans};
}
export interface VectorSceneQuality{ok:boolean;issues:string[];totalPaths:number;maxGraphicPaths:number}
/** In-engine quality self-check: budgets, bounds, overlap and contrast.
 * The engine reports (and compose repairs) its own output; no human check. */
export function assessVectorSceneQuality(scene:{
 backgroundGraphic:import('./vectorForge').VectorGraphic;
 subjects:{subject:string;graphic:import('./vectorForge').VectorGraphic;slot:VectorSceneSlot}[];
 staging?:VectorStagingVariant;
}):VectorSceneQuality{
 const issues:string[]=[];
 const graphics=[scene.backgroundGraphic,...scene.subjects.map(s=>s.graphic)];
 const totalPaths=graphics.reduce((n,g)=>n+g.paths.length,0);
 const maxGraphicPaths=Math.max(...graphics.map(g=>g.paths.length));
 if(maxGraphicPaths>MAX_VECTOR_PATHS)issues.push(`a graphic exceeds the ${MAX_VECTOR_PATHS}-path editable budget`);
 if(totalPaths>300)issues.push('scene path total '+totalPaths+' exceeds the 300 performance budget');
 const ids=new Set<string>();
 for(const [index,graphic] of graphics.entries())
  for(const path of graphic.paths){
   const key=index+':'+(path.pathId??path.name);
   if(ids.has(key))issues.push('duplicate path identity '+key);
   ids.add(key);
  }
 for(const subject of scene.subjects){
  const s=subject.slot;
  const crop=scene.staging==='scale-contrast'?26:2;
  if(s.x<-crop||s.y<-2||s.x+s.width>100+crop||s.y+s.height>102)issues.push(subject.subject+' slot leaves the frame');
  if(s.width<8||s.height<8)issues.push(subject.subject+' slot is too small to read');
 }
 for(let i=0;i<scene.subjects.length;i++)for(let j=i+1;j<scene.subjects.length;j++){
  const a=scene.subjects[i].slot,b=scene.subjects[j].slot;
  const ox=Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x));
  const oy=Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));
  if((ox*oy)/Math.min(a.width*a.height,b.width*b.height)>0.62)
   issues.push(scene.subjects[i].subject+' and '+scene.subjects[j].subject+' overlap too much');
 }
 const luminance=(hex:string)=>{const [r,g,b]=rgbOf(hex);return (0.2126*r+0.7152*g+0.0722*b)/255;};
 const skyColors=scene.backgroundGraphic.paths
  .filter(p=>p.name==='Background sky'||p.name==='Background sky / horizon band')
  .flatMap(p=>p.gradient&&'stops' in p.gradient?p.gradient.stops.map(stop=>stop.color)
   :p.gradient&&'from' in p.gradient?[p.gradient.from,p.gradient.to]
   :p.fill&&p.fill!=='none'?[p.fill]
   :(p.paintStack??[]).flatMap(layer=>layer.kind==='fill'?[layer.color]:[]));
 if(!skyColors.length)skyColors.push('#808080');
 const skyLums=skyColors.map(luminance),skyLum=skyLums.reduce((n,v)=>n+v,0)/skyLums.length;
 for(const subject of scene.subjects){
  const fills=subject.graphic.paths.flatMap(p=>[
   ...(p.fill&&p.fill!=='none'&&/^#/.test(p.fill)?[p.fill]:[]),
   ...(p.paintStack??[]).flatMap(layer=>layer.kind==='fill'?[layer.color]
    :layer.kind==='gradient'&&'stops' in layer.gradient?[layer.gradient.stops[Math.floor(layer.gradient.stops.length/2)].color]:[]),
  ]).filter(f=>/^#[0-9a-f]{6}$/i.test(f));
  if(!fills.length)continue;
  const separated=fills.filter(f=>Math.abs(luminance(f)-skyLum)>=0.16
   ||skyLums.some(bg=>Math.abs(luminance(f)-bg)>=0.3)
   ||(saturation(f)>=0.35&&Math.abs(luminance(f)-skyLum)>=0.07)).length/fills.length;
  if(separated<0.3)issues.push(subject.subject+' has too little contrast against the background');
 }
 return {ok:issues.length===0,issues,totalPaths,maxGraphicPaths};
}
/** Single-prompt scene grammar (English): subjects joined by "and"/commas,
 * with optional setting and mood phrases. Unsupported parts throw honestly. */
export function planVectorScenePrompt(prompt:string):VectorScenePlan{
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>4000)throw Error('Enter a scene prompt of up to 4000 characters.');
 if(prompt.length>200){
  const staged=extractStagedSubjects(prompt);
  if(staged.length>=2){
   const variant:VectorSceneVariant=/sunset|sunrise|dusk|dawn/i.test(prompt)?'sunset':/night/i.test(prompt)?'night':'day';
   return composeVectorScenePlan({subjects:staged.map(s=>({subject:s.subject,prompt:s.subject,slot:{x:s.slot.left/10,y:s.slot.top/10,width:(s.slot.right-s.slot.left)/10,height:(s.slot.bottom-s.slot.top)/10},zIndex:s.z})),background:'sky',variant});
  }
 }
 let text=prompt.trim().replace(/\.$/,'');
 let variant:VectorSceneVariant='day',background:VectorBackgroundKind='sky';
 const setting:[RegExp,VectorBackgroundKind][]=[
  [/\b(?:by|on|at) the (?:sea|ocean|coast|beach)\b/i,'sea'],[/\bin the city\b/i,'city'],
  [/\bin space\b/i,'space'],[/\b(?:in a field|on a farm|in the fields)\b/i,'field'],[/\bat night\b/i,'night']];
 for(const [rx,kind] of setting)if(rx.test(text)){background=kind;text=text.replace(rx,'');break;}
 const moods:[RegExp,VectorSceneVariant][]=[
  [/\b(?:at night|night)\b/i,'night'],[/\b(?:at sunset|at sunrise|sunset|sunrise|dusk|dawn)\b/i,'sunset'],
  [/\b(?:monsoon|in the rain|rainy)\b/i,'monsoon'],[/\b(?:festive|festival)\b/i,'festive'],[/\bminimal\b/i,'minimal']];
 for(const [rx,v] of moods)if(rx.test(text)){variant=v;text=text.replace(rx,'');break;}
 if(background==='night')variant='night';
 const counts:Record<string,number>={two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
 const subjects:{subject:string;prompt:string}[]=[];
 for(const segment of text.split(/\s+and\s+|,/i).map(s=>s.trim()).filter(Boolean)){
  const countMatch=segment.match(/\b(two|three|four|five|six)\b/i);
  const single=segment.replace(/\b(two|three|four)\b/i,'')
   .replace(/\b(trees|houses|boats|cars|mountains|clouds|coins|books|keys|farms|rivers|bridges|factories|cities)\b/gi,
    w=>({trees:'tree',houses:'house',boats:'boat',cars:'car',mountains:'mountain',clouds:'rain cloud',coins:'coin',books:'book',keys:'key',farms:'farm',rivers:'river',bridges:'bridge',factories:'factory',cities:'city skyline'} as Record<string,string>)[w.toLowerCase()]).trim();
  const direction=planSingleVectorPrompt(single); // throws honestly on unsupported
  const subject=direction.title.replace(/ illustration$/,'').toLowerCase();
  const count=countMatch?counts[countMatch[1].toLowerCase()]:1;
  for(let i=0;i<count&&subjects.length<4;i++)subjects.push({subject,prompt:single});
 }
 if(!subjects.length)throw Error('Choose at least one supported subject for the scene.');
 return composeVectorScenePlan({subjects,background,variant});
}
