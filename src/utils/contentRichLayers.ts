import type { CanvasElement, Scene } from '../types/studio';

/**
 * Content-rich world layers (owner verdict 2026-12-23: empty
 * typography / copied reference layout rejected). PulseCut scenes
 * get a real layered place: far background, mid environment,
 * subject, props and foreground, chosen from the caption's meaning.
 * Original Kinocraft code, VectorForge OFF, no reference copied.
 * Typography becomes a small data badge only; the world carries
 * the scene so it reads muted.
 */
export type ContentDomain = 'ocean' | 'clinic' | 'village' | 'school' | 'business' | 'tech' | 'space' | 'place';
export function contentDomain(caption: string): ContentDomain {
  const c = caption.toLowerCase();
  if (/mars|planet|orbit|space|moon|star/.test(c) && !/ocean|sea|underwater|trench|meters|metres/.test(c)) return 'space';
  if (/ocean|sea|underwater|trench|everest|titanic|snailfish|jellyfish|diver|meters|metres|deep|fish|whale|coral/.test(c)) return 'ocean';
  if (/clinic|hospital|patient|doctor|vaccine|medicine|health|blood|mother|children|waiting/.test(c)) return 'clinic';
  if (/school|student|teacher|book|learn|class|exam/.test(c)) return 'school';
  if (/money|taka|price|market|shop|business|sales|income|bank|coin|growth|customers/.test(c)) return 'business';
  if (/phone|computer|software|internet|data|robot|machine|app|code|server/.test(c)) return 'tech';
  if (/village|farm|field|river|pond|tree|rain|crop|goat|house|home/.test(c)) return 'village';
  return 'place';
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const rnd = (seed: number) => { let x = seed * 9301 + 49297; return () => { x = (x * 9301 + 49297) % 233280; return x / 233280; }; };
function particles(seed: number, n: number, color: string, maxY = 700) {
  const r = rnd(seed); let s = '';
  for (let i = 0; i < n; i++) s += `<circle cx="${(r() * 1280).toFixed(0)}" cy="${(r() * maxY).toFixed(0)}" r="${(1.5 + r() * 4).toFixed(1)}" fill="${color}" opacity="${(0.25 + r() * 0.65).toFixed(2)}"/>`;
  return s;
}
const fish = (x: number, y: number, s: number, color: string, flip = 1) =>
  `<g transform="translate(${x} ${y}) scale(${flip * s} ${s})"><path d="M0 0 Q45 -28 95 0 Q45 28 0 0 Z" fill="${color}"/><path d="M0 0 L-38 -26 L-30 0 L-38 26 Z" fill="${color}" opacity=".8"/><circle cx="68" cy="-6" r="5" fill="#071521"/><path d="M35 -18 Q55 -42 78 -20" fill="${color}" opacity=".7"/></g>`;
const jelly = (x: number, y: number, s: number, color: string) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-55 0 A55 48 0 0 1 55 0 Q28 14 0 2 Q-28 14 -55 0Z" fill="${color}" opacity=".9"/><circle cx="-18" cy="-22" r="10" fill="#fff" opacity=".55"/>${[-42,-24,-6,12,32].map((dx,i)=>`<path d="M${dx} 4 Q${dx + (i%2?16:-16)} 55 ${dx} 112" stroke="${color}" stroke-width="6" fill="none" stroke-linecap="round" opacity=".75"/>`).join('')}</g>`;
const person = (x: number, y: number, s: number, coat: string, skin = '#b97a56') =>
  `<g transform="translate(${x} ${y}) scale(${s})"><circle cx="0" cy="-72" r="22" fill="${skin}"/><path d="M-24 -70 A24 24 0 0 1 24 -70 L24 -58 Q0 -76 -24 -58Z" fill="#241a16"/><path d="M-26 -48 Q0 -58 26 -48 L34 42 L14 42 L10 105 L-8 105 L-13 42 L-34 42Z" fill="${coat}"/><path d="M-26 -42 L-58 18 M26 -42 L58 8" stroke="${coat}" stroke-width="17" stroke-linecap="round"/></g>`;
const tree = (x: number, y: number, s: number, leaf = '#2e7d4f') =>
  `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-9" y="-70" width="18" height="92" rx="7" fill="#6b4630"/><circle cx="-42" cy="-92" r="46" fill="${leaf}"/><circle cx="38" cy="-98" r="52" fill="${leaf}"/><circle cx="0" cy="-138" r="58" fill="${leaf}"/><circle cx="-18" cy="-122" r="12" fill="#ffffff" opacity=".18"/></g>`;

function oceanLayers(caption: string, index: number): [string, string][] {
  const c = caption.toLowerCase();
  const depthM = c.match(/([\d,]+)\s*(?:meters|metres)/);
  const depth = depthM ? +depthM[1].replace(/,/g, '') : /everest/.test(c) ? 6000 : /mars/.test(c) ? 11000 : 800;
  const dark = Math.min(1, depth / 11000);
  const top = dark < .1 ? '#2a7fa8' : dark < .35 ? '#14506e' : dark < .7 ? '#0a2c46' : '#041626';
  const bottom = dark < .35 ? '#0a3550' : '#020b16';
  const far = `<defs><linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><rect width="1280" height="720" fill="url(#sea)"/>`
    + (depth < 200 ? `<path d="M0 0 H1280 V58 Q1120 34 960 56 T640 52 T320 58 T0 44Z" fill="#bfe9f2" opacity=".85"/>${[180,420,700,980].map(x=>`<path d="M${x} 55 L${x+150} 560 L${x+250} 560 L${x+90} 55Z" fill="#ffe9a8" opacity="${depth<100?.22:.09}"/>`).join('')}` : '')
    + particles(index * 7 + 3, 90, '#dff6ff')
    + `<path d="M0 650 Q220 590 430 640 T900 630 T1280 610 V720 H0Z" fill="#062033" opacity=".9"/>`;
  let mid = '', subject = '', props = '';
  if (/everest|mountain|peak/.test(c)) {
    mid = `<path d="M120 690 L470 150 L610 330 L760 690Z" fill="#31566b"/><path d="M470 150 L545 250 L500 285 L455 240 L405 285Z" fill="#e8f4f6"/><path d="M470 150 L610 330 L760 690 L560 690 L500 360Z" fill="#24465c"/>`;
    subject = `<path d="M470 150 L610 330 L760 690 H120Z" fill="none"/><g stroke="#ffd166" stroke-width="5" stroke-dasharray="14 12"><path d="M60 118 H1220"/></g><circle cx="470" cy="150" r="13" fill="#ffd166"/>`;
    props = fish(180, 250, .8, '#f2a65a') + fish(1050, 300, .65, '#7fd1c0', -1) + jelly(1120, 170, .7, '#c792ff')
      + `<g font-family="sans-serif" font-weight="800"><rect x="690" y="78" width="330" height="58" rx="29" fill="#041626" opacity=".82"/><text x="855" y="116" text-anchor="middle" font-size="30" fill="#fff">peak still 2 km under</text></g>`;
  } else if (/red light/.test(c)) {
    mid = `<path d="M0 690 Q300 610 620 665 T1280 640 V720 H0Z" fill="#0a2e42"/>${[120,300,1080].map(x=>`<path d="M${x} 690 Q${x-35} 520 ${x+15} 430 Q${x+55} 540 ${x+42} 690Z" fill="#1d7a5f"/>`).join('')}`;
    subject = fish(500, 330, 2.2, '#5b7f95') + `<circle cx="920" cy="250" r="95" fill="#ff5a4e" opacity=".16"/><path d="M840 250 H1000 M920 170 V330" stroke="#ff5a4e" stroke-width="10" stroke-linecap="round" opacity=".65"/>`;
    props = fish(190, 220, .8, '#f2a65a') + fish(1080, 430, .9, '#7fd1c0', -1) + particles(31, 45, '#fff', 560)
      + `<g font-family="sans-serif" font-weight="800"><rect x="70" y="70" width="250" height="64" rx="32" fill="#041626" opacity=".85"/><text x="195" y="113" text-anchor="middle" font-size="36" fill="#fff">30 m</text></g>`;
  } else if (/own light|sunlight|jelly|glow/.test(c)) {
    mid = `<path d="M0 720 L180 520 L360 720Z M920 720 L1120 500 L1280 720Z" fill="#03101d"/>`;
    subject = jelly(430, 250, 1.55, '#ff9fd0') + jelly(820, 330, 1.15, '#7fe7ff') + jelly(1050, 190, .75, '#ffe27a');
    props = fish(170, 470, .9, '#31566b') + particles(47, 130, '#fff2a8')
      + `<g font-family="sans-serif" font-weight="800"><rect x="70" y="70" width="300" height="64" rx="32" fill="#041626" opacity=".85"/><text x="220" y="113" text-anchor="middle" font-size="36" fill="#fff">1,000 m · no sun</text></g>`;
  } else if (/titanic|ship|wreck/.test(c)) {
    mid = `<path d="M0 655 Q360 600 760 645 T1280 625 V720 H0Z" fill="#041827"/>`;
    subject = `<g transform="translate(640 505) rotate(-4)"><path d="M-430 55 L390 55 L300 135 L-300 135Z" fill="#26343d"/><rect x="-360" y="-5" width="650" height="62" fill="#3b4a52"/>${[-300,-190,-80,30,140].map(x=>`<rect x="${x}" y="-105" width="42" height="105" fill="#6e4a3a"/><rect x="${x}" y="-105" width="42" height="20" fill="#1c252b"/>`).join('')}<path d="M390 55 L500 -35 L430 135Z" fill="#26343d"/>${Array.from({length:16},(_,i)=>`<circle cx="${-330+i*42}" cy="28" r="8" fill="#0b1720"/>`).join('')}</g>`;
    props = `<g stroke="#dff6ff" stroke-width="7" stroke-linecap="round" opacity=".8"><path d="M180 120 L330 390 M1100 100 L900 390"/></g><circle cx="180" cy="110" r="22" fill="#dff6ff"/><circle cx="1100" cy="92" r="22" fill="#dff6ff"/>` + particles(61, 70, '#cfeeff')
      + `<g font-family="sans-serif" font-weight="800"><rect x="70" y="70" width="300" height="64" rx="32" fill="#041626" opacity=".85"/><text x="220" y="113" text-anchor="middle" font-size="36" fill="#fff">3,800 m</text></g>`;
  } else if (/snailfish|deepest fish/.test(c)) {
    mid = `<path d="M0 720 L240 500 L520 720Z M760 720 L1040 480 L1280 720Z" fill="#020d18"/>`;
    subject = `<g transform="translate(610 360)"><path d="M-230 0 Q-80 -105 150 -62 Q285 -35 310 0 Q285 42 145 68 Q-90 105 -230 0Z" fill="#f3d9d7"/><path d="M-230 0 L-350 -78 Q-315 0 -350 82Z" fill="#e8bcbc"/><circle cx="205" cy="-22" r="17" fill="#17212b"/><circle cx="211" cy="-28" r="5" fill="#fff"/><path d="M245 28 Q275 42 300 24" stroke="#b97a7a" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M-40 58 Q35 135 115 72" fill="#e8bcbc" opacity=".85"/></g>`;
    props = particles(83, 120, '#dff6ff') + jelly(170, 180, .55, '#7fe7ff')
      + `<g font-family="sans-serif" font-weight="800"><rect x="70" y="70" width="300" height="64" rx="32" fill="#041626" opacity=".85"/><text x="220" y="113" text-anchor="middle" font-size="36" fill="#fff">8,300 m</text></g>`;
  } else if (/challenger|trench|11,000|11000/.test(c)) {
    mid = `<path d="M0 0 L360 720 H0Z M1280 0 L920 720 H1280Z" fill="#020a13"/><path d="M360 720 L520 430 L760 430 L920 720Z" fill="#062033"/>`;
    subject = `<g transform="translate(640 390)"><ellipse cx="0" cy="0" rx="150" ry="72" fill="#d9e6ec"/><rect x="-95" y="-105" width="190" height="58" rx="28" fill="#f2a65a"/><circle cx="-55" cy="5" r="27" fill="#17384d"/><circle cx="35" cy="5" r="27" fill="#17384d"/><path d="M-130 55 L-230 150 M130 55 L230 150" stroke="#d9e6ec" stroke-width="16" stroke-linecap="round"/><path d="M-150 25 L-520 190 L-520 300 L-120 70Z M150 25 L520 190 L520 300 L120 70Z" fill="#fff3b0" opacity=".18"/></g>`;
    props = particles(97, 100, '#dff6ff')
      + `<g font-family="sans-serif" font-weight="800"><rect x="455" y="62" width="370" height="66" rx="33" fill="#041626" opacity=".88"/><text x="640" y="107" text-anchor="middle" font-size="38" fill="#fff">almost 11,000 m</text></g>`;
  } else if (/mars|maps/.test(c)) {
    mid = `<circle cx="900" cy="250" r="175" fill="#c96f4a"/><circle cx="840" cy="205" r="42" fill="#a95535"/><circle cx="965" cy="300" r="58" fill="#b45f3d"/><path d="M735 285 Q900 215 1065 285" stroke="#e8a37c" stroke-width="16" fill="none" opacity=".7"/><path d="M0 720 Q320 590 640 660 T1280 630 V720 H0Z" fill="#020d18"/>`;
    subject = `<g transform="translate(330 430)"><path d="M-230 90 Q0 -40 230 90 L180 170 L-180 170Z" fill="#0a3550"/><path d="M-150 95 L-40 10 L60 95 L140 25 L205 95" stroke="#7fe7ff" stroke-width="9" fill="none"/><circle cx="-40" cy="10" r="12" fill="#ffd166"/><circle cx="140" cy="25" r="12" fill="#ffd166"/></g>`;
    props = particles(113, 90, '#ffffff', 500) + fish(620, 560, .7, '#31566b')
      + `<g font-family="sans-serif" font-weight="800"><rect x="70" y="70" width="360" height="64" rx="32" fill="#041626" opacity=".85"/><text x="250" y="113" text-anchor="middle" font-size="32" fill="#fff">Mars mapped · ocean not</text></g>`;
  } else {
    mid = `<path d="M0 680 Q320 600 680 655 T1280 630 V720 H0Z" fill="#062033"/>`;
    subject = fish(560, 340, 2, '#f2a65a') + jelly(980, 220, .9, '#c792ff');
    props = fish(200, 240, .8, '#7fd1c0') + fish(1080, 470, .75, '#7fd1c0', -1) + particles(index * 13 + 5, 80, '#dff6ff');
  }
  const fg = `<path d="M0 720 V610 Q90 650 150 720Z M1280 720 V590 Q1180 650 1120 720Z" fill="#01070f" opacity=".88"/>`
    + [70, 1210].map(x => `<path d="M${x} 720 Q${x - 28} 580 ${x + 8} 500 Q${x + 42} 600 ${x + 30} 720Z" fill="#0d4d3d" opacity=".9"/>`).join('');
  return [['far background', far], ['mid environment', mid], ['subject', subject], ['props', props], ['foreground', fg]];
}

function landLayers(caption: string, index: number, domain: ContentDomain): [string, string][] {
  const c = caption.toLowerCase();
  const sky = domain === 'tech' ? '#17243d' : domain === 'space' ? '#0b1026' : '#bfe3ef';
  const far = `<rect width="1280" height="720" fill="${sky}"/>`
    + (domain === 'space' ? particles(7, 140, '#fff', 650) + `<circle cx="980" cy="190" r="130" fill="#c96f4a"/><circle cx="930" cy="150" r="34" fill="#a95535"/>`
      : `<circle cx="1080" cy="115" r="62" fill="#ffd166"/><ellipse cx="240" cy="120" rx="150" ry="42" fill="#fff" opacity=".9"/><ellipse cx="760" cy="90" rx="180" ry="46" fill="#fff" opacity=".75"/>`)
    + `<path d="M0 520 Q260 430 560 500 T1280 470 V720 H0Z" fill="${domain==='tech'?'#223657':'#7fb069'}"/><path d="M0 620 Q360 550 760 610 T1280 590 V720 H0Z" fill="${domain==='tech'?'#16263f':'#4e8d4f'}"/>`;
  let mid = tree(150, 560, 1.15) + tree(1130, 550, 1.3) + tree(960, 585, .8);
  let subject = '', props = '';
  if (domain === 'clinic' || domain === 'school' || domain === 'village' || domain === 'place') {
    const roof = domain === 'clinic' ? '#d64545' : '#8a5a3b';
    subject = `<g transform="translate(640 430)"><rect x="-270" y="-90" width="540" height="285" rx="18" fill="#fff4e0"/><path d="M-310 -85 L0 -245 L310 -85Z" fill="${roof}"/><rect x="-55" y="55" width="110" height="140" rx="12" fill="#6b4630"/>${[-190,120].map(x=>`<rect x="${x}" y="-25" width="105" height="105" rx="12" fill="#9fd8e8"/><path d="M${x+52} -25 V80 M${x} 27 H${x+105}" stroke="#fff" stroke-width="8"/>`).join('')}${domain==='clinic'?'<path d="M-18 -205 H18 V-169 H54 V-133 H18 V-97 H-18 V-133 H-54 V-169 H-18Z" fill="#fff"/>':''}</g>`;
    props = person(300, 610, .95, domain === 'clinic' ? '#ffffff' : '#3a86ff') + person(410, 625, .8, '#ff8fab') + person(900, 615, .9, '#ffd166') + person(1005, 630, .72, '#2ec4b6');
    if (/water|vaccine|medicine|clean/.test(c)) props += `<g transform="translate(640 640)"><rect x="-150" y="-35" width="300" height="58" rx="29" fill="#dff6ff"/><path d="M-110 0 Q-55 -28 0 0 T110 0" stroke="#2a9dcc" stroke-width="10" fill="none"/></g>`;
  } else if (domain === 'business') {
    subject = `<g transform="translate(640 470)"><rect x="-360" y="-210" width="720" height="390" rx="28" fill="#fff8ec"/>${[90,150,225,310].map((h,i)=>`<rect x="${-285+i*150}" y="${140-h}" width="92" height="${h}" rx="14" fill="${['#3a86ff','#2ec4b6','#ffd166','#ff8fab'][i]}"/>`).join('')}<path d="M-300 55 L-120 -35 L55 -85 L300 -165" stroke="#14202b" stroke-width="13" fill="none" stroke-linecap="round"/><path d="M300 -165 L245 -160 L285 -112Z" fill="#14202b"/></g>`;
    props = person(220, 625, .85, '#3a86ff') + person(1060, 625, .85, '#ff8fab') + `<circle cx="1080" cy="300" r="58" fill="#ffd166"/><text x="1080" y="322" text-anchor="middle" font-family="sans-serif" font-size="58" font-weight="900" fill="#8a5a00">৳</text>`;
  } else if (domain === 'tech') {
    subject = `<g transform="translate(640 420)"><rect x="-330" y="-230" width="660" height="420" rx="30" fill="#0f1d33" stroke="#3a86ff" stroke-width="8"/>${[0,1,2,3].map(i=>`<rect x="-270" y="${-165+i*82}" width="${430-i*55}" height="34" rx="17" fill="${['#3a86ff','#2ec4b6','#ffd166','#ff8fab'][i]}"/>`).join('')}<circle cx="235" cy="105" r="58" fill="#2ec4b6"/><path d="M205 105 L228 128 L272 78" stroke="#fff" stroke-width="14" fill="none" stroke-linecap="round"/></g>`;
    props = particles(index * 17 + 9, 70, '#9fd8ff', 620) + person(215, 630, .8, '#3a86ff') + person(1070, 630, .8, '#ff8fab');
  } else {
    subject = `<circle cx="640" cy="360" r="170" fill="#ffd166"/><circle cx="580" cy="300" r="42" fill="#e8a37c"/>`;
    props = particles(19, 100, '#fff', 620);
  }
  const num = caption.match(/[\d,]+(?:\.\d+)?\s*(?:taka|minutes?|meters?|metres?|km|%)?/i)?.[0];
  if (num && domain !== 'ocean') props += `<g font-family="sans-serif" font-weight="800"><rect x="64" y="58" width="${Math.min(420, 150 + num.length * 22)}" height="64" rx="32" fill="#14202b" opacity=".88"/><text x="${64 + Math.min(420, 150 + num.length * 22) / 2}" y="101" text-anchor="middle" font-size="34" fill="#fff">${esc(num)}</text></g>`;
  const fg = `<path d="M0 720 V650 Q180 690 340 720Z M1280 720 V640 Q1100 690 940 720Z" fill="${domain==='tech'||domain==='space'?'#050b16':'#2f6b35'}" opacity=".92"/>`;
  return [['far background', far], ['mid environment', mid], ['subject', subject], ['props', props], ['foreground', fg]];
}

export function contentRichScore(scenes: Scene[]): number {
  let score = 0;
  for (const s of scenes) {
    const vis = s.elements.filter(e => !e.hidden);
    score += vis.filter(e => e.label.startsWith('Content world /')).length * 12;
    score += Math.min(vis.length, 24);
    if (vis.some(e => /Story route|Word anchor|headline rule/.test(e.label))) score -= 18;
    if (vis.some(e => e.vectorForge)) score -= 60;
  }
  return score;
}
export function verifyContentRich(scenes: Scene[]): string[] {
  const issues: string[] = [];
  scenes.forEach((s, i) => {
    const vis = s.elements.filter(e => !e.hidden);
    const rich = vis.filter(e => e.label.startsWith('Content world /'));
    if (rich.length < 5) issues.push(`scene ${i + 1}: only ${rich.length} content-world layers`);
    for (const role of ['far background', 'mid environment', 'subject', 'props', 'foreground'])
      if (!rich.some(e => e.label.includes(role))) issues.push(`scene ${i + 1}: missing ${role}`);
    if (vis.some(e => /Story route|Word anchor|headline rule/.test(e.label))) issues.push(`scene ${i + 1}: copied-reference overlay remains`);
    if (vis.some(e => e.vectorForge)) issues.push(`scene ${i + 1}: VectorForge layer`);
  });
  return [...new Set(issues)];
}

const HIDE = /Story route|Word anchor|headline rule|Evidence \/ diagram|Type Motion \/ (headline|subline|list)|MotionForge \/ list|Scene Template \/ (colour-block|list|diagram|accent)|AssetVault · Check Icon/i;
export function applyContentRichLayers(scenes: Scene[]): { scenes: Scene[]; issues: string[]; score: number } {
  const out = scenes.map((scene, index) => {
    const domain = contentDomain(scene.caption);
    const layers = domain === 'ocean' ? oceanLayers(scene.caption, index) : landLayers(scene.caption, index, domain);
    const rich: CanvasElement[] = layers.map(([role, inner], j) => ({
      id: `${scene.id}-content-${j}`, type: 'image',
      label: `Content world / ${domain} / ${role}`,
      x: 0, y: 0, width: 100, height: 100, color: '#ffffff', fontSize: 12,
      opacity: 1, animation: j === 2 ? 'zoom-in' : j === 3 ? 'slide-up' : 'fade',
      easing: 'ease-out', animDuration: 0.9, delay: j * 0.14,
      loopAnimation: j === 2 || j === 3 ? 'float' : 'none', loopSpeed: 0.35 + j * 0.07,
      exitAnimation: 'fade-out', diagram: true, fullBleed: true, zIndex: j,
      motionTracks: { scale: [{ at: 0, value: 1, easing: 'smooth' }, { at: 1, value: 1 + (j + 1) * 0.012, easing: 'smooth' }] },
      imageUrl: `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">${inner}</svg>`)}`,
    }));
    // The world carries the scene: keep only the depth gauge and
    // foreground motes from earlier passes; opaque grounds and
    // typography blocks would bury the subject again.
    const kept = scene.elements
      .filter(e => !HIDE.test(e.label) && (/^D3 data \/ depth gauge/.test(e.label) || /foreground depth mote/.test(e.label) || e.type === 'animated-graphic' || !!e.dataMotion || !!e.geoMotion || !!e.sceneParts?.length || (!!e.vectorGraphic && /Hero|Subject|Place river/.test(e.label))))
      .map(e => ({ ...e, zIndex: (e.zIndex || 0) + 10 }));
    return { ...scene, elements: [...rich, ...kept] };
  });
  return { scenes: out, issues: verifyContentRich(out), score: contentRichScore(out) };
}
