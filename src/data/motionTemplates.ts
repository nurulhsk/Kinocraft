import type {
  AspectRatio,
  CanvasElement,
  CaptionTemplateId,
  EntranceAnimation,
  ExitAnimation,
  GraphicShapeKind,
  LayerSfxPreset,
  LoopAnimation,
  MotionEasing,
  PatternVisualKind,
  Scene,
  TemplateCategory,
  TemplateItem,
  TemplateMotionStyle,
  TransitionType,
} from '../types/studio';
import { createDefaultCaptionStyle } from '../utils/captionEngine';
import { TEMPLATES as FLAGSHIP_TEMPLATES } from './templates';

export const TEMPLATE_CATEGORIES: TemplateCategory[] = [
  'Product',
  'Marketing',
  'Education',
  'Social',
  'Data & Finance',
  'Broadcast',
  'Typography',
  'UI & App',
  'Keynote',
  'Stingers',
];

export const TEMPLATE_MOTION_STYLES: TemplateMotionStyle[] = [
  'Kinetic Spring',
  'Editorial Smooth',
  'Elastic Pop',
  'Broadcast Crisp',
  'Cinematic Slow',
];

interface PaletteSystem {
  id: string;
  bgType: 'solid' | 'gradient';
  bg: string;
  bgAlt: string;
  gradient: string;
  gradientAlt: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  secondary: string;
  captionTpl: CaptionTemplateId;
  audioTrackId: string;
}

const PALETTE_SYSTEMS: PaletteSystem[] = [
  {
    id: 'obsidian-coral',
    bgType: 'gradient',
    bg: '#10131A',
    bgAlt: '#151A24',
    gradient: 'linear-gradient(135deg, #0E1118 0%, #1D2332 100%)',
    gradientAlt: 'linear-gradient(145deg, #161A24 0%, #271E1D 100%)',
    surface: '#1B202C',
    text: '#F8FAFC',
    muted: '#9AA3B2',
    accent: '#FF5722',
    secondary: '#F59E0B',
    captionTpl: 'karaoke-pill',
    audioTrackId: 'track-minimal-beat',
  },
  {
    id: 'midnight-sky',
    bgType: 'gradient',
    bg: '#0B1220',
    bgAlt: '#111B2E',
    gradient: 'linear-gradient(145deg, #0A101E 0%, #162644 100%)',
    gradientAlt: 'linear-gradient(135deg, #0E172A 0%, #1E3252 100%)',
    surface: '#162238',
    text: '#F1F5F9',
    muted: '#94A3B8',
    accent: '#38BDF8',
    secondary: '#818CF8',
    captionTpl: 'neon-glow',
    audioTrackId: 'track-upbeat-tech',
  },
  {
    id: 'pine-emerald',
    bgType: 'gradient',
    bg: '#0D1715',
    bgAlt: '#12211D',
    gradient: 'linear-gradient(140deg, #0B1412 0%, #183029 100%)',
    gradientAlt: 'linear-gradient(145deg, #101F1B 0%, #1D3B32 100%)',
    surface: '#162823',
    text: '#F0FDF4',
    muted: '#94B0A7',
    accent: '#10B981',
    secondary: '#A3E635',
    captionTpl: 'podcast-box',
    audioTrackId: 'track-warm-studio',
  },
  {
    id: 'editorial-ivory',
    bgType: 'solid',
    bg: '#F4EFE6',
    bgAlt: '#EBE4D8',
    gradient: 'linear-gradient(135deg, #F6F1E8 0%, #E9E1D3 100%)',
    gradientAlt: 'linear-gradient(145deg, #EFE9DE 0%, #E4DAC8 100%)',
    surface: '#FFFFFF',
    text: '#14171F',
    muted: '#575E6E',
    accent: '#E11D48',
    secondary: '#D97706',
    captionTpl: 'cinema-editorial',
    audioTrackId: 'track-lofi-focus',
  },
  {
    id: 'espresso-gold',
    bgType: 'gradient',
    bg: '#171210',
    bgAlt: '#211915',
    gradient: 'linear-gradient(145deg, #15100E 0%, #2C211A 100%)',
    gradientAlt: 'linear-gradient(135deg, #1C1512 0%, #34271E 100%)',
    surface: '#241C18',
    text: '#FAF5EE',
    muted: '#B5A598',
    accent: '#F59E0B',
    secondary: '#FB923C',
    captionTpl: 'cinema-editorial',
    audioTrackId: 'track-cinematic-rise',
  },
  {
    id: 'graphite-lime',
    bgType: 'gradient',
    bg: '#111317',
    bgAlt: '#171A20',
    gradient: 'linear-gradient(135deg, #0F1115 0%, #1F242D 100%)',
    gradientAlt: 'linear-gradient(150deg, #14171D 0%, #232B24 100%)',
    surface: '#1B2028',
    text: '#F8FAFC',
    muted: '#9BA3B0',
    accent: '#BEF264',
    secondary: '#34D399',
    captionTpl: 'highlighter-tape',
    audioTrackId: 'track-kinetic-spark',
  },
  {
    id: 'indigo-violet',
    bgType: 'gradient',
    bg: '#121024',
    bgAlt: '#1A1633',
    gradient: 'linear-gradient(140deg, #100E20 0%, #251E47 100%)',
    gradientAlt: 'linear-gradient(150deg, #16132C 0%, #2D2254 100%)',
    surface: '#1E1A3B',
    text: '#F5F3FF',
    muted: '#A8A3C7',
    accent: '#A78BFA',
    secondary: '#38BDF8',
    captionTpl: 'neon-glow',
    audioTrackId: 'track-upbeat-tech',
  },
  {
    id: 'crimson-studio',
    bgType: 'gradient',
    bg: '#1A1014',
    bgAlt: '#24141A',
    gradient: 'linear-gradient(135deg, #180E12 0%, #331922 100%)',
    gradientAlt: 'linear-gradient(150deg, #1F1116 0%, #3B1D27 100%)',
    surface: '#29171E',
    text: '#FFF1F2',
    muted: '#C29FA8',
    accent: '#FB7185',
    secondary: '#FBBF24',
    captionTpl: 'creator-pop',
    audioTrackId: 'track-kinetic-spark',
  },
  {
    id: 'arctic-slate',
    bgType: 'solid',
    bg: '#EDF2F7',
    bgAlt: '#E2E8F0',
    gradient: 'linear-gradient(135deg, #F1F5F9 0%, #DCE6F2 100%)',
    gradientAlt: 'linear-gradient(145deg, #E8EFF7 0%, #D5E2F0 100%)',
    surface: '#FFFFFF',
    text: '#0F172A',
    muted: '#475569',
    accent: '#2563EB',
    secondary: '#0EA5E9',
    captionTpl: 'minimalist-air',
    audioTrackId: 'track-minimal-beat',
  },
  {
    id: 'deep-teal-mint',
    bgType: 'gradient',
    bg: '#0B181C',
    bgAlt: '#102329',
    gradient: 'linear-gradient(140deg, #091519 0%, #15343D 100%)',
    gradientAlt: 'linear-gradient(155deg, #0E1F24 0%, #1A404A 100%)',
    surface: '#142B32',
    text: '#F0FDFA',
    muted: '#8DB3BC',
    accent: '#2DD4BF',
    secondary: '#38BDF8',
    captionTpl: 'typewriter-wire',
    audioTrackId: 'track-minimal-beat',
  },
  {
    id: 'terminal-carbon',
    bgType: 'solid',
    bg: '#0A0C10',
    bgAlt: '#10141B',
    gradient: 'linear-gradient(135deg, #090B0E 0%, #151B24 100%)',
    gradientAlt: 'linear-gradient(145deg, #0E1218 0%, #1B232E 100%)',
    surface: '#141922',
    text: '#E2E8F0',
    muted: '#8592A6',
    accent: '#34D399',
    secondary: '#38BDF8',
    captionTpl: 'typewriter-wire',
    audioTrackId: 'track-upbeat-tech',
  },
  {
    id: 'cobalt-amber',
    bgType: 'gradient',
    bg: '#0D1426',
    bgAlt: '#141E38',
    gradient: 'linear-gradient(135deg, #0C1324 0%, #1B2B52 100%)',
    gradientAlt: 'linear-gradient(155deg, #111B33 0%, #243661 100%)',
    surface: '#172342',
    text: '#F8FAFC',
    muted: '#9BA8C4',
    accent: '#FBBF24',
    secondary: '#FF6B3D',
    captionTpl: 'split-headline',
    audioTrackId: 'track-cinematic-rise',
  },
  {
    id: 'sandstone-terracotta',
    bgType: 'solid',
    bg: '#F3ECE2',
    bgAlt: '#EAE0D2',
    gradient: 'linear-gradient(140deg, #F5EFE6 0%, #E7DBC9 100%)',
    gradientAlt: 'linear-gradient(145deg, #EFE5D8 0%, #DFCEB8 100%)',
    surface: '#FCF9F4',
    text: '#1C1917',
    muted: '#665D54',
    accent: '#EA580C',
    secondary: '#0D9488',
    captionTpl: 'minimalist-air',
    audioTrackId: 'track-warm-studio',
  },
  {
    id: 'charcoal-gold',
    bgType: 'gradient',
    bg: '#141416',
    bgAlt: '#1D1D20',
    gradient: 'linear-gradient(135deg, #121214 0%, #262522 100%)',
    gradientAlt: 'linear-gradient(150deg, #19191C 0%, #302C22 100%)',
    surface: '#212125',
    text: '#FAFAFA',
    muted: '#A1A1AA',
    accent: '#EAB308',
    secondary: '#F97316',
    captionTpl: 'gradient-impact',
    audioTrackId: 'track-cinematic-rise',
  },
  {
    id: 'plum-coral',
    bgType: 'gradient',
    bg: '#18101E',
    bgAlt: '#22162B',
    gradient: 'linear-gradient(135deg, #160E1C 0%, #2E1D3B 100%)',
    gradientAlt: 'linear-gradient(150deg, #1D1226 0%, #382247 100%)',
    surface: '#261831',
    text: '#FAF5FF',
    muted: '#B5A1C4',
    accent: '#F472B6',
    secondary: '#FB923C',
    captionTpl: 'creator-pop',
    audioTrackId: 'track-kinetic-spark',
  },
  {
    id: 'steel-cyan',
    bgType: 'gradient',
    bg: '#11161D',
    bgAlt: '#171E28',
    gradient: 'linear-gradient(135deg, #0F141B 0%, #1F2B38 100%)',
    gradientAlt: 'linear-gradient(145deg, #141B24 0%, #243342 100%)',
    surface: '#1A232E',
    text: '#F1F5F9',
    muted: '#91A0B3',
    accent: '#06B6D4',
    secondary: '#F59E0B',
    captionTpl: 'karaoke-pill',
    audioTrackId: 'track-minimal-beat',
  },
];

interface MotionRecipe {
  style: TemplateMotionStyle;
  easing: MotionEasing;
  entrancePrimary: EntranceAnimation;
  entranceSecondary: EntranceAnimation;
  loop: LoopAnimation;
  exit: ExitAnimation;
  transition: TransitionType;
  transitionAlt: TransitionType;
  animDuration: number;
  sfxPrimary: LayerSfxPreset;
  sfxSecondary: LayerSfxPreset;
}

const MOTION_RECIPES: MotionRecipe[] = [
  {
    style: 'Kinetic Spring',
    easing: 'spring',
    entrancePrimary: 'slide-up',
    entranceSecondary: 'pop',
    loop: 'float',
    exit: 'fade-out',
    transition: 'slide',
    transitionAlt: 'zoom',
    animDuration: 0.5,
    sfxPrimary: 'kinetic-snap',
    sfxSecondary: 'glass-pop',
  },
  {
    style: 'Editorial Smooth',
    easing: 'ease-out',
    entrancePrimary: 'fade',
    entranceSecondary: 'slide-right',
    loop: 'none',
    exit: 'fade-out',
    transition: 'dissolve',
    transitionAlt: 'blur-dissolve',
    animDuration: 0.72,
    sfxPrimary: 'silk-whoosh',
    sfxSecondary: 'warm-bell',
  },
  {
    style: 'Elastic Pop',
    easing: 'elastic',
    entrancePrimary: 'pop',
    entranceSecondary: 'bounce-in',
    loop: 'bob',
    exit: 'zoom-out',
    transition: 'zoom',
    transitionAlt: 'wipe',
    animDuration: 0.62,
    sfxPrimary: 'elastic-boing',
    sfxSecondary: 'rubber-bounce',
  },
  {
    style: 'Broadcast Crisp',
    easing: 'ease-in-out',
    entrancePrimary: 'slide-left',
    entranceSecondary: 'slide-up',
    loop: 'pulse',
    exit: 'slide-right-out',
    transition: 'wipe',
    transitionAlt: 'slide-up',
    animDuration: 0.44,
    sfxPrimary: 'mechanical-tick',
    sfxSecondary: 'data-chime',
  },
  {
    style: 'Cinematic Slow',
    easing: 'ease-out',
    entrancePrimary: 'blur-in',
    entranceSecondary: 'zoom-in',
    loop: 'shimmer',
    exit: 'fade-out',
    transition: 'dip-black',
    transitionAlt: 'blur-dissolve',
    animDuration: 0.85,
    sfxPrimary: 'sub-riser',
    sfxSecondary: 'vinyl-shimmer',
  },
];

const LAYOUT_IDS = [
  'split-hero-bar',
  'center-kinetic-poster',
  'device-mobile-reel',
  'donut-market-story',
  'line-growth-deck',
  'funnel-conversion-reel',
  'browser-tour-walkthrough',
  'broadcast-lower-third',
  'comparison-showdown',
  'process-architecture',
  'chat-dialogue-story',
  'editorial-minimal-cinema',
  'metric-hero-burst',
  'checklist-tutorial',
  'isometric-emblem-stinger',
  'dual-stat-proof',
  'radial-spotlight-reveal',
  'timeline-milestone-story',
  'notification-cascade',
  'typographic-kinetic-cut',
] as const;

type LayoutId = (typeof LAYOUT_IDS)[number];

const PATTERN_KINDS: PatternVisualKind[] = [
  'iso-grid',
  'orbital',
  'wave-mesh',
  'bauhaus',
  'radial-burst',
  'data-matrix',
  'constellation',
  'topography',
  'circuit-board',
  'soundwave',
  'prism-rays',
  'hex-hive',
  'mountain-layers',
  'radar-sweep',
  'dna-helix',
  'ribbon-flow',
  'grid-perspective',
  'molecular-graph',
  'arch-portal',
  'dot-halftone',
];

const GRAPHIC_SHAPES: GraphicShapeKind[] = [
  'arrow-right',
  'arrow-curved',
  'arrow-double',
  'starburst',
  'shield-crest',
  'hexagon',
  'diamond',
  'ribbon-banner',
  'seal-check',
  'spark-cluster',
  'corner-frame',
  'underline-swoosh',
  'squiggle-wave',
  'target-reticle',
  'play-tri',
  'bracket-pair',
  'dotted-arc',
  'step-chevron',
  'crown-badge',
  'lightning-flash',
];

const LUCIDE_ICON_POOL = [
  'Rocket',
  'Sparkles',
  'TrendingUp',
  'Layers',
  'Cpu',
  'ShieldCheck',
  'Zap',
  'Globe',
  'BarChart3',
  'Compass',
  'Activity',
  'Award',
  'Briefcase',
  'CheckCircle2',
  'Clock',
  'Cloud',
  'Code2',
  'Database',
  'Flame',
  'Gauge',
  'Headphones',
  'Lightbulb',
  'Lock',
  'Megaphone',
  'Mic',
  'MonitorPlay',
  'Palette',
  'PieChart',
  'PlayCircle',
  'Radio',
  'Send',
  'Smartphone',
  'Star',
  'Target',
  'Terminal',
  'Tv',
  'Users',
  'Video',
  'Wallet',
  'Workflow',
];

interface CategoryBlueprintSeed {
  category: TemplateCategory;
  count: number;
  prefixes: string[];
  subjects: string[];
  industries: string[];
  preferredLayouts: LayoutId[];
  preferredRatios: AspectRatio[];
  metricPool: Array<{ value: string; label: string; delta: string }>;
  ctaPool: string[];
  checklistBank: string[][];
  stepsBank: string[][];
  comparisonBank: Array<[string, string]>;
}

const CATEGORY_SEEDS: CategoryBlueprintSeed[] = [
  {
    category: 'Product',
    count: 48, // +2 flagship = 50
    prefixes: ['Next-Gen', 'Modular', 'Instant', 'Zero-Friction', 'Cloud', 'Adaptive', 'Unified', 'Autonomous'],
    subjects: [
      'Feature Drop Showcase',
      'Changelog Release Reel',
      'Workspace Launch Deck',
      'API Integration Tour',
      'Hardware Design Reveal',
      'Workflow Automation Demo',
    ],
    industries: ['B2B SaaS', 'Developer Tools', 'AI Software', 'Consumer Hardware', 'Productivity', 'Cloud Infra'],
    preferredLayouts: ['browser-tour-walkthrough', 'split-hero-bar', 'process-architecture', 'device-mobile-reel', 'comparison-showdown', 'checklist-tutorial'],
    preferredRatios: ['16:9', '9:16', '1:1', '4:5'],
    metricPool: [
      { value: '4.2x', label: 'Faster Shipping Velocity', delta: '+320% YoY' },
      { value: '99.98%', label: 'Global Uptime SLA', delta: 'Zero Downtime' },
      { value: '18ms', label: 'Edge Sync Latency', delta: '-64% Faster' },
      { value: '62%', label: 'Less Manual Busywork', delta: '11h Saved/Wk' },
      { value: '120K+', label: 'Active Workspace Teams', delta: '+48% QoQ' },
      { value: '3 Min', label: 'Guided Team Setup', delta: 'No Code Needed' },
    ],
    ctaPool: ['Start Your Free Workspace', 'Explore Release Notes', 'Book a Live Product Tour', 'Upgrade Your Workflow Today'],
    checklistBank: [
      ['Real-time multiplayer sync', 'One-click version rollbacks', 'SOC2 enterprise security'],
      ['Zero-config cloud deploy', 'Automated test previews', 'Instant Slack & Linear alerts'],
      ['Custom brand tokens built-in', 'Role-based team permissions', 'Native mobile companion app'],
    ],
    stepsBank: [
      ['Connect Repo', 'Auto-Build Pipeline', 'Ship Worldwide'],
      ['Import Workspace', 'Configure Automations', 'Track Live KPIs'],
      ['Capture Specs', 'Approve Prototypes', 'Publish Release'],
    ],
    comparisonBank: [
      ['Fragmented spreadsheets & email threads', 'One live synchronized command center'],
      ['Hours of manual QA & handoffs', 'Automated preview builds in seconds'],
      ['Static slides that go stale daily', 'Interactive metrics updated in real time'],
    ],
  },
  {
    category: 'Marketing',
    count: 48, // +2 flagship = 50
    prefixes: ['High-Convert', 'Editorial', 'Velocity', 'Campaign', 'Spotlight', 'Growth', 'Prestige', 'Dynamic'],
    subjects: [
      'Brand Launch Manifesto',
      'Paid Social Conversion Ad',
      'Customer Case Study',
      'Seasonal Offer Promo',
      'Webinar Registration Hook',
      'ROI Value Breakdown',
    ],
    industries: ['E-Commerce', 'DTC Retail', 'Performance Ads', 'Agency', 'SaaS Growth', 'Luxury Brand'],
    preferredLayouts: ['funnel-conversion-reel', 'comparison-showdown', 'metric-hero-burst', 'split-hero-bar', 'dual-stat-proof', 'editorial-minimal-cinema'],
    preferredRatios: ['9:16', '1:1', '16:9', '4:5'],
    metricPool: [
      { value: '+214%', label: 'Qualified Pipeline Lift', delta: 'In 60 Days' },
      { value: '3.8x', label: 'Return On Ad Spend', delta: 'Verified ROAS' },
      { value: '-41%', label: 'Customer Acquisition Cost', delta: 'Q4 Benchmark' },
      { value: '48.6%', label: 'Landing Page Conversion', delta: '+19pt Uplift' },
      { value: '$1.4M', label: 'Attributed Launch Revenue', delta: 'First 30 Days' },
      { value: '94%', label: 'Brand Recall Score', delta: 'Top 5% Industry' },
    ],
    ctaPool: ['Claim Limited Launch Offer', 'Reserve Your Free Seat', 'See Full Customer Story', 'Get Your Custom ROI Plan'],
    checklistBank: [
      ['3-second thumb-stopping hook', 'Verified customer proof points', 'Clear conversion offer frame'],
      ['Multi-ratio feed optimization', 'High-contrast kinetic captions', 'Brand-safe typography grid'],
      ['Retargeting-ready outro CTA', 'Quantified value comparison', 'Broadcast-ready pacing'],
    ],
    stepsBank: [
      ['Hook Attention', 'Prove Value', 'Convert Leads'],
      ['Audit Funnel', 'Launch Creative', 'Scale Winners'],
      ['Attract Buyers', 'Build Trust', 'Close Revenue'],
    ],
    comparisonBank: [
      ['Generic static banner ads ignored in feed', 'Scroll-stopping motion story with live proof'],
      ['Guessing campaign impact across channels', 'Unified attribution & instant ROI clarity'],
      ['Slow agency turnaround taking weeks', 'Launch fresh studio creatives in minutes'],
    ],
  },
  {
    category: 'Education',
    count: 49, // +1 flagship = 50
    prefixes: ['Visual', 'Interactive', 'Guided', 'STEM', 'Micro-Course', 'Concept', 'Deep-Dive', 'Academy'],
    subjects: [
      'Concept Diagram Lesson',
      'Step-by-Step Study Guide',
      'Science Principle Explainer',
      'Historical Timeline Story',
      'Framework Breakdown',
      'Quiz & Summary Card',
      'Masterclass Module Intro',
    ],
    industries: ['STEM Learning', 'EdTech', 'University Course', 'Corporate Training', 'Creator Academy', 'Design School'],
    preferredLayouts: ['process-architecture', 'checklist-tutorial', 'timeline-milestone-story', 'comparison-showdown', 'donut-market-story', 'editorial-minimal-cinema'],
    preferredRatios: ['16:9', '9:16', '1:1', '4:5'],
    metricPool: [
      { value: '88%', label: 'Concept Retention Rate', delta: 'Visual Learning' },
      { value: '5 Min', label: 'Bite-Sized Lesson Arc', delta: 'High Completion' },
      { value: '3 Core', label: 'Mental Models Mastered', delta: 'Step-by-Step' },
      { value: '96%', label: 'Learner Completion Score', delta: '+2.4x Engagement' },
      { value: '12 Laws', label: 'Foundational Principles', delta: 'Visualized' },
      { value: '100%', label: 'Captioned Accessibility', delta: 'Multi-Device' },
    ],
    ctaPool: ['Save This Visual Lesson', 'Download Full Study Sheet', 'Continue to Module 02', 'Take the 60-Second Quiz'],
    checklistBank: [
      ['Break complex theory into 3 visuals', 'Anchor definitions with real examples', 'Recap key formula before outro'],
      ['Highlight cause-and-effect motion', 'Color-code variables consistently', 'Pace captions at 140 WPM'],
      ['Compare common myths vs facts', 'Summarize actionable takeaways', 'Prompt active recall question'],
    ],
    stepsBank: [
      ['Observe Phenomenon', 'Map Core Mechanism', 'Apply Real Example'],
      ['Define Term', 'Visualize Diagram', 'Test Mastery'],
      ['Question Premise', 'Analyze Evidence', 'Lock Key Insight'],
    ],
    comparisonBank: [
      ['Dense walls of textbook paragraphs', 'Clear animated diagrams you grasp instantly'],
      ['Passive memorization forgotten tomorrow', 'Structured visual models built for recall'],
      ['Abstract jargon without context', 'Everyday analogies with live step markers'],
    ],
  },
  {
    category: 'Social',
    count: 49, // +1 flagship = 50
    prefixes: ['Viral', 'Creator', 'Shorts', 'Reels', 'Hook-First', 'Trend', 'Story', 'Pulse'],
    subjects: [
      '3-Second Hook Opener',
      'Top-5 Listicle Reel',
      'Podcast Audiogram Clip',
      'LinkedIn Carousel Motion',
      'Behind-The-Scenes Cut',
      'Creator Milestone Recap',
      'Myth-Buster Short',
    ],
    industries: ['Creator Economy', 'YouTube Shorts', 'Instagram Reels', 'TikTok Growth', 'LinkedIn Brand', 'Podcasting'],
    preferredLayouts: ['typographic-kinetic-cut', 'center-kinetic-poster', 'chat-dialogue-story', 'notification-cascade', 'metric-hero-burst', 'device-mobile-reel'],
    preferredRatios: ['9:16', '4:5', '1:1', '16:9'],
    metricPool: [
      { value: '84%', label: '3-Second Hook Hold', delta: 'Top Creator Tier' },
      { value: '2.6M', label: 'Organic Feed Views', delta: '+410% Reach' },
      { value: '14.8%', label: 'Save & Share Ratio', delta: 'Viral Velocity' },
      { value: '45 Sec', label: 'High-Retention Cut', delta: 'Zero Dead Air' },
      { value: '19K+', label: 'New Subscribers Added', delta: 'Single Reel' },
      { value: '98%', label: 'Sound-Off Readability', delta: 'Kinetic Captions' },
    ],
    ctaPool: ['Follow for Part 2 Tomorrow', 'Save This Playbook Now', 'Comment "GUIDE" Below', 'Subscribe & Turn On Alerts'],
    checklistBank: [
      ['Visual pattern interrupt at 0.3s', 'Word-by-word kinetic subtitles', 'Safe-zone aligned typography'],
      ['Punchy 3-word chunk rhythm', 'Sound-design foley on every cut', 'Loopable seamless ending'],
      ['High-contrast mobile legibility', 'Bold curiosity gap opener', 'Direct comment prompt CTA'],
    ],
    stepsBank: [
      ['Interrupt Scroll', 'Deliver Fast Proof', 'Trigger Share Loop'],
      ['State Bold Claim', 'Show Visual Receipt', 'Pin Next Episode'],
      ['Spark Curiosity', 'Unpack 3 Tactics', 'Invite Discussion'],
    ],
    comparisonBank: [
      ['Slow talking-head intros that lose 60% viewers', 'Kinetic hook frames locking eyes in 0.5s'],
      ['Unreadable tiny captions covered by UI', 'Social safe-zone captions built for phones'],
      ['Flat silence between points', 'Snappy transitions & per-layer foley accents'],
    ],
  },
  {
    category: 'Data & Finance',
    count: 50,
    prefixes: ['Quarterly', 'Executive', 'Live', 'Treasury', 'Portfolio', 'Macro', 'Cohort', 'Benchmark', 'Forecast', 'Annual'],
    subjects: [
      'ARR Velocity Report',
      'Market Share Breakdown',
      'Conversion Funnel Audit',
      'Earnings Call Recap',
      'Unit Economics Deck',
    ],
    industries: ['Fintech', 'Venture Capital', 'Enterprise BI', 'WealthTech', 'SaaS Finance', 'Crypto & Macro'],
    preferredLayouts: ['line-growth-deck', 'donut-market-story', 'funnel-conversion-reel', 'split-hero-bar', 'dual-stat-proof', 'metric-hero-burst'],
    preferredRatios: ['16:9', '1:1', '4:5', '9:16'],
    metricPool: [
      { value: '$28.4M', label: 'Annual Recurring Revenue', delta: '+142% YoY' },
      { value: '126%', label: 'Net Dollar Retention', delta: 'Top Quartile' },
      { value: '82.4%', label: 'Blended Gross Margin', delta: '+4.8pt QoQ' },
      { value: '14.2 Mo', label: 'CAC Payback Period', delta: '-3.1 Months' },
      { value: '5.12%', label: 'Automated Yield APY', delta: 'Daily Compound' },
      { value: '$4.8B', label: 'Processed Annual Volume', delta: 'Audited Live' },
    ],
    ctaPool: ['Download Full Q4 Investor Deck', 'Explore Interactive Metrics', 'Schedule CFO Briefing', 'Read Full Financial Report'],
    checklistBank: [
      ['Tabular numerals for crisp alignment', 'Audited multi-quarter growth curve', 'Segment share breakdown'],
      ['Cohort retention trendline', 'Gross margin expansion callout', 'Forward guidance summary'],
      ['Automated daily yield compounding', 'Real-time liquidity visibility', 'Zero hidden basis-point fees'],
    ],
    stepsBank: [
      ['Top-Line Expansion', 'Margin Efficiency', 'Cash-Flow Forecast'],
      ['Acquire Cohort', 'Expand Seats', 'Compound NRR'],
      ['Allocate Treasury', 'Automate Sweeps', 'Report Live Yield'],
    ],
    comparisonBank: [
      ['Static PDF tables buried in investor emails', 'Animated boardroom metrics told in 15 seconds'],
      ['Delayed month-end spreadsheet closes', 'Continuous real-time financial telemetry'],
      ['Fragmented regional revenue silos', 'Unified multi-currency performance dashboard'],
    ],
  },
  {
    category: 'Broadcast',
    count: 50,
    prefixes: ['Studio', 'Network', 'Live', 'Prime', 'Documentary', 'Breaking', 'Headline', 'Desk', 'Arena', 'Channel'],
    subjects: [
      'Lower-Third Speaker ID',
      'News Desk Ticker Package',
      'Documentary Chapter Card',
      'Sports Scoreboard Stinger',
      'Livestream Starting Soon',
    ],
    industries: ['Broadcast TV', 'Live Streaming', 'Sports Media', 'Documentary Film', 'Newsroom', 'Podcast Network'],
    preferredLayouts: ['broadcast-lower-third', 'editorial-minimal-cinema', 'dual-stat-proof', 'timeline-milestone-story', 'split-hero-bar', 'radial-spotlight-reveal'],
    preferredRatios: ['16:9', '9:16', '1:1', '4:5'],
    metricPool: [
      { value: '60 FPS', label: 'Broadcast Motion Grade', delta: 'Crisp Alpha' },
      { value: 'LIVE', label: 'Global Studio Feed', delta: '4K Ready' },
      { value: 'CH 01', label: 'Primary Desk Graphics', delta: 'On-Air Kit' },
      { value: '00:15', label: 'Segment Intro Bumper', delta: 'Cue Locked' },
      { value: '1080p', label: 'Safe-Title Broadcast Grid', delta: 'EBU Compliant' },
      { value: '24-Bit', label: 'Foley & Voice Sync', delta: 'Ducking Ready' },
    ],
    ctaPool: ['Stay Tuned — Up Next', 'Watch Full Live Coverage', 'Subscribe to Studio Network', 'Join the Live Q&A Chat'],
    checklistBank: [
      ['Broadcast title-safe grid margins', 'High-legibility speaker nameplates', 'Clean left-to-right wipe reveals'],
      ['Instant topic headline swapping', 'Synchronized audio stinger cues', 'Consistent channel accent bar'],
      ['Dual-camera guest name cards', 'Live segment clock placement', 'Zero-clutter lower-third framing'],
    ],
    stepsBank: [
      ['Cold Open Slate', 'Anchor Lower-Third', 'Segment Transition'],
      ['Breaking Banner', 'Key Data Graphic', 'Expert Commentary'],
      ['Pre-Show Countdown', 'Host Introduction', 'Live Discussion'],
    ],
    comparisonBank: [
      ['Cluttered amateur stream overlays', 'Network-grade minimalist broadcast identity'],
      ['Static text plates with abrupt cuts', 'Fluid slide-and-wipe editorial news motion'],
      ['Mismatched fonts across show segments', 'Unified show graphics system in every scene'],
    ],
  },
  {
    category: 'Typography',
    count: 50,
    prefixes: ['Swiss', 'Kinetic', 'Brutalist', 'Editorial', 'Monolith', 'Avant', 'Expressive', 'Minimal', 'Velocity', 'Typographic'],
    subjects: [
      'Manifesto Opener',
      'Punch-Word Trailer',
      'Quote Sequence Reel',
      'Poster Grid Motion',
      'Title Credit Sequence',
    ],
    industries: ['Brand Studio', 'Design Agency', 'Fashion Editorial', 'Film Titles', 'Architecture', 'Creative Direction'],
    preferredLayouts: ['typographic-kinetic-cut', 'center-kinetic-poster', 'editorial-minimal-cinema', 'radial-spotlight-reveal', 'isometric-emblem-stinger', 'timeline-milestone-story'],
    preferredRatios: ['16:9', '9:16', '4:5', '1:1'],
    metricPool: [
      { value: '01—04', label: 'Editorial Rhythm Cuts', delta: 'Beat Locked' },
      { value: '120 BPM', label: 'Kinetic Word Cadence', delta: 'Spring Ease' },
      { value: '100%', label: 'Vector Sharp Type', delta: 'Any Ratio' },
      { value: '4 Acts', label: 'Narrative Type Arc', delta: 'Zero Clutter' },
      { value: 'PRO', label: 'Art-Directed Hierarchy', delta: '2+1 Font Rule' },
      { value: '8X', label: 'Faster Title Turnaround', delta: 'Instant Edit' },
    ],
    ctaPool: ['Read the Full Manifesto', 'Explore the 2026 Collection', 'Follow Our Design Journal', 'Commission Your Brand Film'],
    checklistBank: [
      ['Optical scale contrast between scenes', 'Balanced multi-line headline breaks', 'Deliberate negative space'],
      ['Elastic & spring entrance timing', 'Accent swoosh & rule dividers', 'Harmonized kinetic subtitles'],
      ['Zero stock photo dependency', 'Instant brand color re-theming', 'Smooth dissolve & push bridges'],
    ],
    stepsBank: [
      ['Bold Statement', 'Rhythmic Expansion', 'Memorable Signature'],
      ['Tension Phrase', 'Visual Pause', 'Resolution Headline'],
      ['Act I Premise', 'Act II Proof', 'Act III Manifest'],
    ],
    comparisonBank: [
      ['Default template fonts with cramped margins', 'Gallery-grade Swiss typographic composition'],
      ['Linear robotic text fades', 'Choreographed spring & blur-focus kinetics'],
      ['Unfocused multi-paragraph slides', 'One commanding visual idea per frame'],
    ],
  },
  {
    category: 'UI & App',
    count: 50,
    prefixes: ['Mobile', 'Desktop', 'Interactive', 'Touch', 'Micro-UI', 'Design-Sys', 'Dark-UI', 'Glass', 'Native', 'Flow'],
    subjects: [
      'Onboarding Flow Demo',
      'Checkout UX Showcase',
      'Notification Cascade Reel',
      'Chat Assistant Walkthrough',
      'Dashboard Spotlight',
    ],
    industries: ['Mobile Apps', 'Consumer Tech', 'SaaS UX', 'Fintech App', 'Health & Fitness', 'AI Assistant'],
    preferredLayouts: ['device-mobile-reel', 'browser-tour-walkthrough', 'chat-dialogue-story', 'notification-cascade', 'checklist-tutorial', 'split-hero-bar'],
    preferredRatios: ['9:16', '16:9', '4:5', '1:1'],
    metricPool: [
      { value: '4.9 ★', label: 'App Store Rating', delta: '42K Reviews' },
      { value: '1.2s', label: 'Checkout Completion', delta: '1-Tap Pay' },
      { value: '3.4x', label: 'Day-30 App Retention', delta: 'Guided UX' },
      { value: '850K', label: 'Daily Active Sessions', delta: 'Android & iOS' },
      { value: '0.4s', label: 'Instant Response Time', delta: 'Native Feel' },
      { value: '+68%', label: 'Onboarding Finish Rate', delta: '3-Screen Flow' },
    ],
    ctaPool: ['Download Free on Android & iOS', 'Try the Interactive Demo', 'Install Browser Extension', 'Start Your 14-Day Trial'],
    checklistBank: [
      ['Crisp mobile & browser device frames', 'Animated toast & alert pop-ins', 'Guided 3-tap user journey'],
      ['Live chat message choreography', 'Clear UI callout highlights', 'Zero-clutter feature spotlight'],
      ['Smooth zoom-in bridge transitions', 'Tactile glass-pop sound cues', 'App Store preview ready'],
    ],
    stepsBank: [
      ['Launch App', 'Trigger Smart Action', 'Celebrate Result'],
      ['Open Dashboard', 'Filter Live View', 'Share Instantly'],
      ['Ask Prompt', 'Review Live Card', 'Approve In 1 Tap'],
    ],
    comparisonBank: [
      ['Shaky raw screen recordings with tiny text', 'Crisp vector UI cards readable on any phone'],
      ['Confusing 12-click feature dumps', 'Focused 3-scene user value walkthrough'],
      ['Silent cursor movements', 'Tactile micro-interactions with foley sync'],
    ],
  },
  {
    category: 'Keynote',
    count: 50,
    prefixes: ['Summit', 'Annual', 'Stage', 'Vision', 'Founder', 'Global', 'Opening', 'Executive', 'Future', 'Spotlight'],
    subjects: [
      'Conference Opener Reel',
      'Speaker Lineup Reveal',
      'Event Countdown Bumper',
      'Award Nominee Showcase',
      'Product Keynote Deck',
    ],
    industries: ['Tech Summit', 'Developer Conf', 'Design Conference', 'Corporate Townhall', 'Investor Day', 'Awards Gala'],
    preferredLayouts: ['radial-spotlight-reveal', 'timeline-milestone-story', 'center-kinetic-poster', 'broadcast-lower-third', 'process-architecture', 'metric-hero-burst'],
    preferredRatios: ['16:9', '1:1', '9:16', '4:5'],
    metricPool: [
      { value: '12,000', label: 'Global Summit Attendees', delta: '48 Countries' },
      { value: '36', label: 'Keynote Stage Speakers', delta: 'Live Streamed' },
      { value: 'OCT 14', label: 'Mainstage Launch Date', delta: 'San Francisco' },
      { value: '4 Tracks', label: 'Hands-On Workshops', delta: 'All-Access Pass' },
      { value: '16:9 4K', label: 'LED Stage Wall Ready', delta: 'High Contrast' },
      { value: 'DAY 01', label: 'Opening Keynote Vision', delta: 'Main Auditorium' },
    ],
    ctaPool: ['Reserve Your Keynote Pass', 'View Full Speaker Schedule', 'Watch Live on Mainstage', 'Register for Early Access'],
    checklistBank: [
      ['High-contrast LED wall readability', 'Dramatic dip-to-black & blur bridges', 'Clear date, venue & track metadata'],
      ['Speaker portrait & title lockups', 'Cinematic sub-riser audio cues', 'Multi-session agenda pacing'],
      ['Seamless stage intro-to-talk handoff', 'Executive typography hierarchy', 'Instant sponsor logo slot'],
    ],
    stepsBank: [
      ['Stage Countdown', 'Vision Headline', 'Speaker Welcome'],
      ['Opening Keynote', 'Live Product Demo', 'Community Awards'],
      ['Morning Sessions', 'Deep-Dive Labs', 'Closing Reception'],
    ],
    comparisonBank: [
      ['Forgettable static title slides before talks', 'Cinematic stage openers that electrify the room'],
      ['Hard-to-read crowded schedule PDFs', 'Animated track cards synced to keynote music'],
      ['Disconnected event promo assets', 'Cohesive summit graphics from teaser to stage'],
    ],
  },
  {
    category: 'Stingers',
    count: 50,
    prefixes: ['Geometric', 'Prism', 'Orbital', 'Quantum', 'Monogram', 'Pulse', 'Kinetic', 'Vector', 'Neon', 'Studio'],
    subjects: [
      'Logo Emblem Opener',
      'Channel Intro Bumper',
      'Outro Subscribe Card',
      'Partner Lockup Reveal',
      'Transition Wipe Stinger',
    ],
    industries: ['Brand Identity', 'YouTube Studio', 'Motion Branding', 'Esports & Gaming', 'Agency Reel', 'SaaS Media'],
    preferredLayouts: ['isometric-emblem-stinger', 'radial-spotlight-reveal', 'center-kinetic-poster', 'typographic-kinetic-cut', 'editorial-minimal-cinema'],
    preferredRatios: ['16:9', '9:16', '1:1', '4:5'],
    metricPool: [
      { value: '5 SEC', label: 'Snappy Brand Bumper', delta: 'Instant Recall' },
      { value: '100%', label: 'Editable Vector Rig', delta: 'Swap Any Icon' },
      { value: '2-BEAT', label: 'Audio-Locked Reveal', delta: 'Foley Included' },
      { value: '4 RATIOS', label: 'Cross-Channel Ready', delta: '16:9 to 9:16' },
      { value: 'ZERO', label: 'Plugin Dependencies', delta: 'Native Canvas' },
      { value: 'PRO FX', label: 'Elastic & Blur Motion', delta: 'Studio Curves' },
    ],
    ctaPool: ['Subscribe for Weekly Drops', 'Visit Our Brand Hub', 'Watch Next Episode', 'Follow @StudioHandle'],
    checklistBank: [
      ['Instant icon & brand-name swap', 'Procedural geometric motion backdrop', 'Built-in whoosh & bell foley'],
      ['Fast 3-scene intro/reveal/outro arc', 'Works on dark or light themes', 'Clean zoom & wipe transitions'],
      ['Zero external assets needed', 'Crisp at 1080p & 4K export', 'Ready for voiceover taglines'],
    ],
    stepsBank: [
      ['Geometric Build', 'Brand Mark Reveal', 'Tagline Lockup'],
      ['Motion Flash', 'Emblem Center', 'Channel CTA'],
      ['Signal Pulse', 'Partner Co-Brand', 'Clean Fade Out'],
    ],
    comparisonBank: [
      ['Unmemorable cold cuts with no identity', 'Signature 5-second motion stinger on every video'],
      ['Rigid rendered MP4 intros you cannot edit', 'Fully customizable vector layers, colors & audio'],
      ['Generic stock swooshes used everywhere', 'Bespoke geometric pattern & icon choreography'],
    ],
  },
];

function deterministicNumber(seed: number, min: number, max: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  const frac = x - Math.floor(x);
  return Math.floor(min + frac * (max - min + 1));
}

function makeSfx(preset: LayerSfxPreset, volume = 0.65) {
  return {
    enabled: true,
    preset,
    trigger: 'on-enter' as const,
    physicsCoupling: true,
    volume,
    pitchShift: 0,
    brightness: 0.78,
    spatialPan: 'auto' as const,
    delayOffsetMs: 0,
  };
}

interface BlueprintContext {
  globalIdx: number;
  localIdx: number;
  category: TemplateCategory;
  name: string;
  industry: string;
  aspectRatio: AspectRatio;
  layoutId: LayoutId;
  palette: PaletteSystem;
  motion: MotionRecipe;
  patternKind: PatternVisualKind;
  graphicShape: GraphicShapeKind;
  lucideIcon: string;
  secondaryIcon: string;
  metric: { value: string; label: string; delta: string };
  cta: string;
  checklist: string[];
  steps: string[];
  comparison: [string, string];
  chartValues: number[];
  chartLabels: string[];
  donutValues: number[];
  donutLabels: string[];
}

function buildScenesForBlueprint(ctx: BlueprintContext): Scene[] {
  const {
    globalIdx,
    name,
    industry,
    aspectRatio,
    layoutId,
    palette,
    motion,
    patternKind,
    graphicShape,
    lucideIcon,
    secondaryIcon,
    metric,
    cta,
    checklist,
    steps,
    comparison,
    chartValues,
    chartLabels,
    donutValues,
    donutLabels,
  } = ctx;

  const isVertical = aspectRatio === '9:16' || aspectRatio === '4:5';
  const idBase = `mt-${globalIdx}`;
  const mkEl = (
    sceneNum: number,
    elNum: number,
    partial: Omit<CanvasElement, 'id' | 'zIndex' | 'opacity'> & {
      zIndex?: number;
      opacity?: number;
    }
  ): CanvasElement => ({
    id: `${idBase}-s${sceneNum}-e${elNum}`,
    opacity: partial.opacity ?? 1,
    zIndex: partial.zIndex ?? elNum,
    easing: partial.easing ?? motion.easing,
    animDuration: partial.animDuration ?? motion.animDuration,
    exitAnimation: partial.exitAnimation ?? motion.exit,
    ...partial,
  });

  // Scene 1: Bespoke Opening Hero tailored to layoutId + aspectRatio
  const scene1Elements: CanvasElement[] = [];

  // Subtle decorative procedural pattern or graphic shape on Scene 1 for visual richness
  if (
    layoutId === 'center-kinetic-poster' ||
    layoutId === 'isometric-emblem-stinger' ||
    layoutId === 'radial-spotlight-reveal' ||
    layoutId === 'typographic-kinetic-cut'
  ) {
    scene1Elements.push(
      mkEl(1, 1, {
        type: 'pattern-visual',
        label: 'Kinetic Backdrop',
        x: isVertical ? 8 : 50,
        y: isVertical ? 8 : 10,
        width: isVertical ? 84 : 44,
        height: isVertical ? 36 : 78,
        color: palette.accent,
        secondaryColor: palette.secondary,
        bgColor: palette.surface,
        patternKind,
        visualSeed: globalIdx * 17 + 3,
        fontSize: 16,
        opacity: 0.92,
        animation: 'zoom-in',
        loopAnimation: motion.loop,
        loopSpeed: 0.85,
        delay: 0.05,
        zIndex: 1,
      })
    );
  }

  switch (layoutId) {
    case 'split-hero-bar': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'step-badge',
          label: 'Category Kicker',
          x: 7,
          y: isVertical ? 9 : 13,
          width: isVertical ? 54 : 34,
          height: 10,
          accentValue: '01',
          text: industry,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 17,
          animation: motion.entrancePrimary,
          delay: 0.08,
          soundFx: makeSfx(motion.sfxPrimary, 0.55),
        }),
        mkEl(1, 2, {
          type: 'heading',
          label: 'Hero Headline',
          x: 7,
          y: isVertical ? 22 : 28,
          width: isVertical ? 86 : 44,
          height: isVertical ? 20 : 28,
          text: name,
          color: palette.text,
          fontSize: isVertical ? 34 : 36,
          animation: motion.entrancePrimary,
          delay: 0.2,
        }),
        mkEl(1, 3, {
          type: 'body',
          label: 'Hero Subcopy',
          x: 7,
          y: isVertical ? 43 : 60,
          width: isVertical ? 84 : 42,
          height: 14,
          text: `${metric.value} ${metric.label.toLowerCase()} engineered for ${industry.toLowerCase()} leaders.`,
          color: palette.muted,
          fontSize: 18,
          animation: 'fade',
          delay: 0.38,
        }),
        mkEl(1, 4, {
          type: 'chart',
          label: 'Performance Bars',
          x: isVertical ? 7 : 54,
          y: isVertical ? 58 : 16,
          width: isVertical ? 86 : 40,
          height: isVertical ? 28 : 64,
          text: `${industry} Growth`,
          chartValues,
          chartLabels,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 16,
          animation: motion.entranceSecondary,
          delay: 0.3,
          soundFx: makeSfx(motion.sfxSecondary, 0.5),
        })
      );
      break;
    }

    case 'donut-market-story': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'heading',
          label: 'Data Headline',
          x: 7,
          y: isVertical ? 10 : 14,
          width: isVertical ? 86 : 46,
          height: isVertical ? 18 : 26,
          text: name,
          color: palette.text,
          fontSize: 34,
          animation: motion.entrancePrimary,
          delay: 0.12,
          soundFx: makeSfx(motion.sfxPrimary, 0.55),
        }),
        mkEl(1, 2, {
          type: 'metric',
          label: 'Primary KPI',
          x: 7,
          y: isVertical ? 30 : 46,
          width: isVertical ? 86 : 42,
          height: isVertical ? 18 : 30,
          text: metric.value,
          subtext: `${metric.label} · ${metric.delta}`,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 40,
          animation: 'pop',
          delay: 0.3,
        }),
        mkEl(1, 3, {
          type: 'donut-chart',
          label: 'Segment Share Ring',
          x: isVertical ? 12 : 56,
          y: isVertical ? 52 : 14,
          width: isVertical ? 76 : 38,
          height: isVertical ? 32 : 68,
          text: `${industry} Mix`,
          chartValues: donutValues,
          chartLabels: donutLabels,
          color: palette.accent,
          secondaryColor: palette.secondary,
          bgColor: palette.surface,
          fontSize: 16,
          animation: motion.entranceSecondary,
          delay: 0.25,
          soundFx: makeSfx('data-chime', 0.55),
        })
      );
      break;
    }

    case 'line-growth-deck': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'vector-icon',
          label: 'Topic Emblem',
          x: 7,
          y: isVertical ? 9 : 12,
          width: isVertical ? 16 : 10,
          height: isVertical ? 10 : 14,
          lucideIconName: lucideIcon,
          badgeStyle: 'card',
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 22,
          animation: 'pop',
          loopAnimation: motion.loop,
          delay: 0.08,
        }),
        mkEl(1, 2, {
          type: 'heading',
          label: 'Trend Title',
          x: isVertical ? 26 : 19,
          y: isVertical ? 10 : 12,
          width: isVertical ? 67 : 74,
          height: 16,
          text: name,
          color: palette.text,
          fontSize: 32,
          animation: motion.entrancePrimary,
          delay: 0.16,
          soundFx: makeSfx(motion.sfxPrimary, 0.5),
        }),
        mkEl(1, 3, {
          type: 'line-chart',
          label: 'Velocity Curve',
          x: 7,
          y: isVertical ? 28 : 32,
          width: 86,
          height: isVertical ? 34 : 48,
          text: `${metric.label} (${metric.delta})`,
          chartValues,
          chartLabels,
          color: palette.accent,
          secondaryColor: palette.secondary,
          bgColor: palette.surface,
          fontSize: 16,
          animation: motion.entranceSecondary,
          delay: 0.28,
          soundFx: makeSfx('data-chime', 0.55),
        }),
        mkEl(1, 4, {
          type: 'ui-toast',
          label: 'Live Callout',
          x: isVertical ? 10 : 54,
          y: isVertical ? 66 : 64,
          width: isVertical ? 80 : 38,
          height: 14,
          text: `${metric.value} ${metric.delta}`,
          subtext: `${industry} live benchmark`,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 16,
          animation: 'slide-up',
          delay: 0.5,
        })
      );
      break;
    }

    case 'funnel-conversion-reel': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'heading',
          label: 'Funnel Title',
          x: 7,
          y: isVertical ? 10 : 14,
          width: isVertical ? 86 : 44,
          height: isVertical ? 18 : 26,
          text: name,
          color: palette.text,
          fontSize: 33,
          animation: motion.entrancePrimary,
          delay: 0.12,
          soundFx: makeSfx(motion.sfxPrimary, 0.55),
        }),
        mkEl(1, 2, {
          type: 'body',
          label: 'Funnel Summary',
          x: 7,
          y: isVertical ? 29 : 44,
          width: isVertical ? 84 : 42,
          height: 16,
          text: `Convert attention into ${metric.value} ${metric.label.toLowerCase()} with clear stage pacing.`,
          color: palette.muted,
          fontSize: 18,
          animation: 'fade',
          delay: 0.28,
        }),
        mkEl(1, 3, {
          type: 'funnel-chart',
          label: 'Stage Funnel',
          x: isVertical ? 8 : 53,
          y: isVertical ? 48 : 14,
          width: isVertical ? 84 : 41,
          height: isVertical ? 36 : 68,
          text: 'Conversion Pipeline',
          chartValues: [100, 74, 48, 29],
          chartLabels: ['Reach', 'Engaged', 'Trial', 'Active'],
          color: palette.accent,
          secondaryColor: palette.secondary,
          bgColor: palette.surface,
          fontSize: 15,
          animation: motion.entranceSecondary,
          delay: 0.25,
          soundFx: makeSfx('data-chime', 0.5),
        })
      );
      break;
    }

    case 'device-mobile-reel': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'device-frame',
          label: 'Mobile Showcase',
          x: isVertical ? 14 : 56,
          y: isVertical ? 10 : 11,
          width: isVertical ? 72 : 34,
          height: isVertical ? 44 : 74,
          text: name,
          subtext: `${metric.value} · ${metric.label}`,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 20,
          animation: 'zoom-in',
          loopAnimation: 'float',
          delay: 0.12,
          soundFx: makeSfx(motion.sfxPrimary, 0.55),
        }),
        mkEl(1, 2, {
          type: 'heading',
          label: 'Mobile Headline',
          x: 7,
          y: isVertical ? 58 : 20,
          width: isVertical ? 86 : 45,
          height: isVertical ? 16 : 26,
          text: name,
          color: palette.text,
          fontSize: 33,
          animation: motion.entrancePrimary,
          delay: 0.24,
        }),
        mkEl(1, 3, {
          type: 'ui-toast',
          label: 'Live App Notification',
          x: 7,
          y: isVertical ? 75 : 54,
          width: isVertical ? 86 : 44,
          height: 14,
          text: `${metric.delta} — ${industry}`,
          subtext: checklist[0],
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 16,
          animation: 'slide-up',
          delay: 0.42,
          soundFx: makeSfx('glass-pop', 0.55),
        })
      );
      break;
    }

    case 'browser-tour-walkthrough': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'heading',
          label: 'Product Tour Title',
          x: 7,
          y: isVertical ? 9 : 11,
          width: 86,
          height: 15,
          text: name,
          color: palette.text,
          fontSize: 32,
          animation: motion.entrancePrimary,
          delay: 0.1,
          soundFx: makeSfx(motion.sfxPrimary, 0.55),
        }),
        mkEl(1, 2, {
          type: 'browser-card',
          label: 'Interactive Browser View',
          x: 7,
          y: isVertical ? 27 : 30,
          width: isVertical ? 86 : 56,
          height: isVertical ? 36 : 52,
          text: `${industry} Workspace`,
          subtext: `${metric.value} ${metric.label}`,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 18,
          animation: 'slide-up',
          delay: 0.24,
        }),
        mkEl(1, 3, {
          type: 'checklist',
          label: 'Key Highlights',
          x: isVertical ? 7 : 66,
          y: isVertical ? 66 : 30,
          width: isVertical ? 86 : 28,
          height: isVertical ? 20 : 52,
          text: 'Built-In Capabilities',
          listItems: checklist,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 15,
          animation: motion.entranceSecondary,
          delay: 0.4,
        })
      );
      break;
    }

    case 'broadcast-lower-third': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'pattern-visual',
          label: 'Studio Broadcast Grid',
          x: 5,
          y: 8,
          width: 90,
          height: isVertical ? 44 : 52,
          color: palette.accent,
          secondaryColor: palette.secondary,
          bgColor: palette.surface,
          patternKind,
          visualSeed: globalIdx * 23 + 7,
          fontSize: 16,
          opacity: 0.72,
          animation: 'fade',
          delay: 0.05,
          zIndex: 1,
        }),
        mkEl(1, 2, {
          type: 'step-badge',
          label: 'On-Air Flag',
          x: 8,
          y: isVertical ? 14 : 15,
          width: isVertical ? 52 : 28,
          height: 10,
          accentValue: 'LIVE',
          text: industry,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 16,
          animation: 'slide-left',
          delay: 0.12,
          zIndex: 3,
          soundFx: makeSfx('mechanical-tick', 0.55),
        }),
        mkEl(1, 3, {
          type: 'callout',
          label: 'Lower-Third Nameplate',
          x: 7,
          y: isVertical ? 56 : 56,
          width: 86,
          height: isVertical ? 24 : 26,
          text: name,
          subtext: `${industry} · ${metric.value} ${metric.label}`,
          color: palette.text,
          bgColor: palette.surface,
          fontSize: 26,
          animation: 'slide-right',
          delay: 0.26,
          zIndex: 4,
          soundFx: makeSfx(motion.sfxPrimary, 0.55),
        })
      );
      break;
    }

    case 'comparison-showdown': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'heading',
          label: 'Comparison Title',
          x: 7,
          y: isVertical ? 10 : 12,
          width: 86,
          height: 16,
          text: name,
          color: palette.text,
          fontSize: 33,
          animation: motion.entrancePrimary,
          delay: 0.1,
          soundFx: makeSfx(motion.sfxPrimary, 0.55),
        }),
        mkEl(1, 2, {
          type: 'comparison',
          label: 'Before vs After',
          x: 7,
          y: isVertical ? 29 : 32,
          width: 86,
          height: isVertical ? 38 : 48,
          text: 'Before vs Now',
          listItems: [comparison[0], comparison[1]],
          color: palette.accent,
          secondaryColor: palette.secondary,
          bgColor: palette.surface,
          fontSize: 17,
          animation: motion.entranceSecondary,
          delay: 0.28,
          soundFx: makeSfx(motion.sfxSecondary, 0.55),
        }),
        mkEl(1, 3, {
          type: 'step-badge',
          label: 'Outcome Metric',
          x: 7,
          y: isVertical ? 70 : 82,
          width: isVertical ? 76 : 44,
          height: 10,
          accentValue: metric.value,
          text: metric.label,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 16,
          animation: 'pop',
          delay: 0.48,
        })
      );
      break;
    }

    case 'process-architecture': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'heading',
          label: 'Architecture Heading',
          x: 7,
          y: isVertical ? 10 : 12,
          width: 86,
          height: 16,
          text: name,
          color: palette.text,
          fontSize: 33,
          animation: motion.entrancePrimary,
          delay: 0.1,
          soundFx: makeSfx(motion.sfxPrimary, 0.55),
        }),
        mkEl(1, 2, {
          type: 'process-flow',
          label: '3-Stage Motion Flow',
          x: 7,
          y: isVertical ? 30 : 34,
          width: 86,
          height: isVertical ? 34 : 36,
          text: `${industry} Blueprint`,
          listItems: steps,
          color: palette.accent,
          secondaryColor: palette.secondary,
          bgColor: palette.surface,
          fontSize: 16,
          animation: motion.entranceSecondary,
          delay: 0.28,
          soundFx: makeSfx('data-chime', 0.55),
        }),
        mkEl(1, 3, {
          type: 'progress-bar',
          label: 'Readiness Bar',
          x: 7,
          y: isVertical ? 68 : 74,
          width: 86,
          height: 12,
          text: `${metric.label} · ${metric.value}`,
          accentValue: `${deterministicNumber(globalIdx + 5, 76, 96)}%`,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 15,
          animation: 'slide-right',
          delay: 0.48,
        })
      );
      break;
    }

    case 'chat-dialogue-story': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'heading',
          label: 'Dialogue Hook',
          x: 7,
          y: isVertical ? 9 : 11,
          width: 86,
          height: 14,
          text: name,
          color: palette.text,
          fontSize: 31,
          animation: motion.entrancePrimary,
          delay: 0.08,
        }),
        mkEl(1, 2, {
          type: 'chat-bubble',
          label: 'Question Bubble',
          x: 7,
          y: isVertical ? 26 : 30,
          width: isVertical ? 82 : 56,
          height: isVertical ? 20 : 22,
          text: `How do top ${industry.toLowerCase()} teams reach ${metric.value}?`,
          subtext: 'Team Lead · Just now',
          color: palette.text,
          bgColor: palette.surface,
          fontSize: 17,
          animation: 'slide-right',
          delay: 0.22,
          soundFx: makeSfx('glass-pop', 0.55),
        }),
        mkEl(1, 3, {
          type: 'chat-bubble',
          label: 'Answer Bubble',
          x: isVertical ? 11 : 36,
          y: isVertical ? 50 : 56,
          width: isVertical ? 82 : 57,
          height: isVertical ? 22 : 24,
          text: checklist[0] + ' — ' + metric.delta,
          subtext: 'Motion Playbook · Verified',
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 17,
          animation: 'pop',
          delay: 0.48,
          soundFx: makeSfx('warm-bell', 0.5),
        })
      );
      break;
    }

    case 'metric-hero-burst': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'graphic-shape',
          label: 'Kinetic Accent',
          x: isVertical ? 66 : 74,
          y: isVertical ? 10 : 12,
          width: 18,
          height: isVertical ? 14 : 22,
          graphicShapeKind: graphicShape,
          color: palette.accent,
          secondaryColor: palette.secondary,
          fontSize: 18,
          animation: 'rotate-in',
          loopAnimation: motion.loop,
          delay: 0.1,
          zIndex: 1,
        }),
        mkEl(1, 2, {
          type: 'metric',
          label: 'Hero KPI Block',
          x: 7,
          y: isVertical ? 16 : 16,
          width: isVertical ? 86 : 60,
          height: isVertical ? 30 : 42,
          text: metric.value,
          subtext: `${metric.label} · ${metric.delta}`,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 54,
          animation: 'pop',
          delay: 0.16,
          zIndex: 2,
          soundFx: makeSfx(motion.sfxPrimary, 0.65),
        }),
        mkEl(1, 3, {
          type: 'heading',
          label: 'Supporting Title',
          x: 7,
          y: isVertical ? 52 : 63,
          width: 86,
          height: 18,
          text: name,
          color: palette.text,
          fontSize: 30,
          animation: 'slide-up',
          delay: 0.36,
          zIndex: 3,
        })
      );
      break;
    }

    case 'checklist-tutorial': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'vector-icon',
          label: 'Guide Icon',
          x: 7,
          y: 11,
          width: isVertical ? 16 : 10,
          height: isVertical ? 10 : 14,
          lucideIconName: lucideIcon,
          badgeStyle: 'solid',
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 22,
          animation: 'pop',
          delay: 0.08,
        }),
        mkEl(1, 2, {
          type: 'heading',
          label: 'Checklist Title',
          x: isVertical ? 26 : 20,
          y: 11,
          width: isVertical ? 67 : 72,
          height: 16,
          text: name,
          color: palette.text,
          fontSize: 32,
          animation: motion.entrancePrimary,
          delay: 0.16,
          soundFx: makeSfx(motion.sfxPrimary, 0.55),
        }),
        mkEl(1, 3, {
          type: 'checklist',
          label: 'Action Steps',
          x: 7,
          y: isVertical ? 28 : 32,
          width: 86,
          height: isVertical ? 46 : 48,
          text: `${industry} Essential Checklist`,
          listItems: checklist,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 18,
          animation: 'slide-up',
          delay: 0.3,
          soundFx: makeSfx('mechanical-tick', 0.5),
        })
      );
      break;
    }

    case 'dual-stat-proof': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'heading',
          label: 'Proof Title',
          x: 7,
          y: isVertical ? 10 : 12,
          width: 86,
          height: 16,
          text: name,
          color: palette.text,
          fontSize: 33,
          animation: motion.entrancePrimary,
          delay: 0.1,
          soundFx: makeSfx(motion.sfxPrimary, 0.55),
        }),
        mkEl(1, 2, {
          type: 'stat-pair',
          label: 'Dual Metrics',
          x: 7,
          y: isVertical ? 30 : 33,
          width: 86,
          height: isVertical ? 30 : 34,
          text: metric.value,
          subtext: metric.label,
          accentValue: metric.delta,
          color: palette.accent,
          secondaryColor: palette.secondary,
          bgColor: palette.surface,
          fontSize: 30,
          animation: motion.entranceSecondary,
          delay: 0.26,
          soundFx: makeSfx('data-chime', 0.55),
        }),
        mkEl(1, 3, {
          type: 'body',
          label: 'Context Note',
          x: 7,
          y: isVertical ? 65 : 72,
          width: 84,
          height: 12,
          text: `Benchmarked across leading ${industry.toLowerCase()} teams with live verification.`,
          color: palette.muted,
          fontSize: 18,
          animation: 'fade',
          delay: 0.44,
        })
      );
      break;
    }

    case 'notification-cascade': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'heading',
          label: 'Alert Headline',
          x: 7,
          y: isVertical ? 10 : 12,
          width: isVertical ? 86 : 44,
          height: isVertical ? 16 : 26,
          text: name,
          color: palette.text,
          fontSize: 33,
          animation: motion.entrancePrimary,
          delay: 0.1,
        }),
        mkEl(1, 2, {
          type: 'ui-toast',
          label: 'Signal Toast 1',
          x: isVertical ? 7 : 54,
          y: isVertical ? 30 : 16,
          width: isVertical ? 86 : 40,
          height: 15,
          text: `${metric.value} Milestone Hit`,
          subtext: metric.label,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 16,
          animation: 'slide-left',
          delay: 0.22,
          soundFx: makeSfx('glass-pop', 0.55),
        }),
        mkEl(1, 3, {
          type: 'ui-toast',
          label: 'Signal Toast 2',
          x: isVertical ? 7 : 54,
          y: isVertical ? 48 : 36,
          width: isVertical ? 86 : 40,
          height: 15,
          text: checklist[0],
          subtext: `${industry} · Active`,
          color: palette.secondary,
          bgColor: palette.surface,
          fontSize: 16,
          animation: 'slide-left',
          delay: 0.42,
          soundFx: makeSfx('data-chime', 0.5),
        }),
        mkEl(1, 4, {
          type: 'ui-toast',
          label: 'Signal Toast 3',
          x: isVertical ? 7 : 54,
          y: isVertical ? 66 : 56,
          width: isVertical ? 86 : 40,
          height: 15,
          text: checklist[1],
          subtext: metric.delta,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 16,
          animation: 'slide-left',
          delay: 0.62,
        })
      );
      break;
    }

    case 'timeline-milestone-story': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'heading',
          label: 'Timeline Headline',
          x: 7,
          y: isVertical ? 9 : 11,
          width: 86,
          height: 14,
          text: name,
          color: palette.text,
          fontSize: 32,
          animation: motion.entrancePrimary,
          delay: 0.08,
          soundFx: makeSfx(motion.sfxPrimary, 0.55),
        }),
        mkEl(1, 2, {
          type: 'step-badge',
          label: 'Phase 01',
          x: 7,
          y: isVertical ? 26 : 30,
          width: isVertical ? 86 : 42,
          height: 12,
          accentValue: '01',
          text: steps[0],
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 17,
          animation: 'slide-right',
          delay: 0.2,
        }),
        mkEl(1, 3, {
          type: 'step-badge',
          label: 'Phase 02',
          x: isVertical ? 7 : 52,
          y: isVertical ? 41 : 30,
          width: isVertical ? 86 : 41,
          height: 12,
          accentValue: '02',
          text: steps[1],
          color: palette.secondary,
          bgColor: palette.surface,
          fontSize: 17,
          animation: 'slide-right',
          delay: 0.36,
        }),
        mkEl(1, 4, {
          type: 'progress-bar',
          label: 'Milestone Trajectory',
          x: 7,
          y: isVertical ? 58 : 50,
          width: 86,
          height: 18,
          text: `03 · ${steps[2]} (${metric.value})`,
          accentValue: `${deterministicNumber(globalIdx + 11, 82, 98)}%`,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 17,
          animation: 'slide-up',
          delay: 0.52,
        })
      );
      break;
    }

    case 'editorial-minimal-cinema': {
      scene1Elements.push(
        mkEl(1, 1, {
          type: 'graphic-shape',
          label: 'Editorial Swoosh',
          x: 8,
          y: isVertical ? 14 : 18,
          width: isVertical ? 32 : 20,
          height: 8,
          graphicShapeKind: 'underline-swoosh',
          color: palette.accent,
          secondaryColor: palette.secondary,
          fontSize: 16,
          animation: 'slide-right',
          delay: 0.08,
        }),
        mkEl(1, 2, {
          type: 'heading',
          label: 'Editorial Statement',
          x: 8,
          y: isVertical ? 25 : 29,
          width: 84,
          height: isVertical ? 26 : 30,
          text: name,
          color: palette.text,
          fontSize: isVertical ? 38 : 44,
          animation: 'blur-in',
          delay: 0.18,
          soundFx: makeSfx('silk-whoosh', 0.55),
        }),
        mkEl(1, 3, {
          type: 'body',
          label: 'Editorial Subtitle',
          x: 8,
          y: isVertical ? 54 : 62,
          width: isVertical ? 82 : 64,
          height: 16,
          text: `${industry} · ${metric.value} ${metric.label} · ${metric.delta}`,
          color: palette.muted,
          fontSize: 20,
          animation: 'fade',
          delay: 0.42,
        })
      );
      break;
    }

    case 'isometric-emblem-stinger':
    case 'radial-spotlight-reveal':
    case 'center-kinetic-poster':
    case 'typographic-kinetic-cut':
    default: {
      scene1Elements.push(
        mkEl(1, 2, {
          type: 'vector-icon',
          label: 'Hero Brand Mark',
          x: isVertical ? 38 : 8,
          y: isVertical ? 18 : 16,
          width: isVertical ? 24 : 14,
          height: isVertical ? 16 : 20,
          lucideIconName: lucideIcon,
          badgeStyle: 'solid',
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 28,
          animation: 'pop',
          loopAnimation: motion.loop,
          delay: 0.12,
          zIndex: 2,
          soundFx: makeSfx(motion.sfxPrimary, 0.65),
        }),
        mkEl(1, 3, {
          type: 'heading',
          label: 'Poster Display Title',
          x: 8,
          y: isVertical ? 48 : 40,
          width: isVertical ? 84 : 44,
          height: isVertical ? 22 : 28,
          text: name,
          color: palette.text,
          fontSize: isVertical ? 36 : 38,
          animation: motion.entrancePrimary,
          delay: 0.24,
          zIndex: 3,
        }),
        mkEl(1, 4, {
          type: 'step-badge',
          label: 'Signature Tag',
          x: 8,
          y: isVertical ? 72 : 71,
          width: isVertical ? 76 : 40,
          height: 10,
          accentValue: metric.value,
          text: `${industry} · ${metric.delta}`,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 16,
          animation: 'slide-up',
          delay: 0.42,
          zIndex: 4,
        })
      );
      break;
    }
  }

  // Scene 2: Proof / Mechanism / Motion Breakdown (genuinely varied by index parity!)
  const s2Variant = globalIdx % 4;
  const scene2Elements: CanvasElement[] =
    s2Variant === 0
      ? [
          mkEl(2, 1, {
            type: 'heading',
            label: 'Mechanism Title',
            x: 7,
            y: 11,
            width: 86,
            height: 15,
            text: `How ${industry} Teams Scale Faster`,
            color: palette.text,
            fontSize: 32,
            animation: motion.entrancePrimary,
            delay: 0.1,
            soundFx: makeSfx(motion.sfxPrimary, 0.55),
          }),
          mkEl(2, 2, {
            type: 'process-flow',
            label: 'Three-Step Flow',
            x: 7,
            y: isVertical ? 30 : 32,
            width: 86,
            height: isVertical ? 36 : 38,
            text: 'Choreographed Workflow',
            listItems: steps,
            color: palette.accent,
            secondaryColor: palette.secondary,
            bgColor: palette.surface,
            fontSize: 16,
            animation: motion.entranceSecondary,
            delay: 0.28,
            soundFx: makeSfx('data-chime', 0.5),
          }),
          mkEl(2, 3, {
            type: 'ui-toast',
            label: 'Result Highlight',
            x: 7,
            y: isVertical ? 70 : 74,
            width: 86,
            height: 13,
            text: `${metric.value} ${metric.label}`,
            subtext: metric.delta,
            color: palette.accent,
            bgColor: palette.surface,
            fontSize: 16,
            animation: 'pop',
            delay: 0.5,
          }),
        ]
      : s2Variant === 1
        ? [
            mkEl(2, 1, {
              type: 'heading',
              label: 'Proof Heading',
              x: 7,
              y: 11,
              width: 86,
              height: 15,
              text: `${metric.value} ${metric.label}`,
              color: palette.text,
              fontSize: 34,
              animation: motion.entrancePrimary,
              delay: 0.1,
              soundFx: makeSfx(motion.sfxPrimary, 0.55),
            }),
            mkEl(2, 2, {
              type: 'chart',
              label: 'Momentum Chart',
              x: 7,
              y: isVertical ? 29 : 31,
              width: isVertical ? 86 : 52,
              height: isVertical ? 32 : 50,
              text: 'Quarterly Performance',
              chartValues,
              chartLabels,
              color: palette.accent,
              bgColor: palette.surface,
              fontSize: 16,
              animation: 'slide-up',
              delay: 0.24,
            }),
            mkEl(2, 3, {
              type: 'stat-pair',
              label: 'Verified Uplift',
              x: isVertical ? 7 : 62,
              y: isVertical ? 64 : 31,
              width: isVertical ? 86 : 31,
              height: isVertical ? 20 : 50,
              text: metric.value,
              subtext: metric.label,
              accentValue: metric.delta,
              color: palette.secondary,
              bgColor: palette.surface,
              fontSize: 26,
              animation: 'pop',
              delay: 0.42,
              soundFx: makeSfx('data-chime', 0.5),
            }),
          ]
        : s2Variant === 2
          ? [
              mkEl(2, 1, {
                type: 'heading',
                label: 'Advantage Heading',
                x: 7,
                y: 11,
                width: 86,
                height: 15,
                text: `Why Leaders Choose This Approach`,
                color: palette.text,
                fontSize: 32,
                animation: motion.entrancePrimary,
                delay: 0.1,
              }),
              mkEl(2, 2, {
                type: 'comparison',
                label: 'Old vs Modern',
                x: 7,
                y: isVertical ? 29 : 31,
                width: 86,
                height: isVertical ? 44 : 50,
                text: 'Direct Impact Comparison',
                listItems: [comparison[0], comparison[1]],
                color: palette.accent,
                secondaryColor: palette.secondary,
                bgColor: palette.surface,
                fontSize: 17,
                animation: motion.entranceSecondary,
                delay: 0.28,
                soundFx: makeSfx(motion.sfxSecondary, 0.55),
              }),
            ]
          : [
              mkEl(2, 1, {
                type: 'heading',
                label: 'Feature Highlights',
                x: 7,
                y: 11,
                width: 86,
                height: 15,
                text: `Built for Modern ${industry}`,
                color: palette.text,
                fontSize: 32,
                animation: motion.entrancePrimary,
                delay: 0.1,
              }),
              mkEl(2, 2, {
                type: 'checklist',
                label: 'Core Capabilities',
                x: 7,
                y: isVertical ? 29 : 31,
                width: isVertical ? 86 : 54,
                height: isVertical ? 36 : 50,
                text: 'Included In Every Cut',
                listItems: checklist,
                color: palette.accent,
                bgColor: palette.surface,
                fontSize: 17,
                animation: 'slide-right',
                delay: 0.24,
                soundFx: makeSfx('mechanical-tick', 0.5),
              }),
              mkEl(2, 3, {
                type: 'vector-icon',
                label: 'Accent Badge',
                x: isVertical ? 36 : 66,
                y: isVertical ? 68 : 34,
                width: isVertical ? 28 : 24,
                height: isVertical ? 18 : 42,
                lucideIconName: secondaryIcon,
                badgeStyle: 'card',
                color: palette.secondary,
                bgColor: palette.surface,
                fontSize: 34,
                animation: 'zoom-in',
                loopAnimation: motion.loop,
                delay: 0.4,
              }),
            ];

  // Scene 3: Closing CTA & Brand Lockup
  const scene3Elements: CanvasElement[] = [
    mkEl(3, 1, {
      type: 'graphic-shape',
      label: 'Closing Accent',
      x: isVertical ? 38 : 44,
      y: isVertical ? 14 : 12,
      width: isVertical ? 24 : 12,
      height: isVertical ? 12 : 16,
      graphicShapeKind: graphicShape,
      color: palette.accent,
      secondaryColor: palette.secondary,
      fontSize: 18,
      animation: 'pop',
      loopAnimation: motion.loop,
      delay: 0.08,
    }),
    mkEl(3, 2, {
      type: 'heading',
      label: 'Closing Headline',
      x: 10,
      y: isVertical ? 30 : 32,
      width: 80,
      height: 20,
      text: cta,
      color: palette.text,
      fontSize: isVertical ? 34 : 38,
      animation: motion.entrancePrimary,
      delay: 0.2,
      soundFx: makeSfx(motion.sfxPrimary, 0.6),
    }),
    mkEl(3, 3, {
      type: 'callout',
      label: 'Primary Action Card',
      x: isVertical ? 12 : 20,
      y: isVertical ? 54 : 58,
      width: isVertical ? 76 : 60,
      height: isVertical ? 18 : 20,
      text: `${name} — Ready to Customize`,
      subtext: `${metric.value} ${metric.label} · Edit every layer & export`,
      color: palette.bg === '#F4EFE6' || palette.bg === '#EDF2F7' || palette.bg === '#F3ECE2' ? '#FFFFFF' : '#FFFFFF',
      bgColor: palette.accent,
      fontSize: 20,
      animation: 'pop',
      delay: 0.4,
      soundFx: makeSfx('warm-bell', 0.6),
    }),
  ];

  const dur1 = Number((3.5 + (globalIdx % 3) * 0.5).toFixed(1));
  const dur2 = Number((4.0 + ((globalIdx + 1) % 3) * 0.5).toFixed(1));
  const dur3 = Number((3.0 + ((globalIdx + 2) % 2) * 0.5).toFixed(1));

  const scenes: Scene[] = [
    {
      id: `${idBase}-s1`,
      title: 'Opening Hook',
      duration: dur1,
      backgroundType: palette.bgType,
      backgroundColor: palette.bg,
      backgroundGradient: palette.bgType === 'gradient' ? palette.gradient : undefined,
      transition: 'dissolve',
      transitionDuration: 0.45,
      caption: `${name}: achieve ${metric.value} ${metric.label.toLowerCase()} for ${industry.toLowerCase()} teams.`,
      elements: scene1Elements,
    },
    {
      id: `${idBase}-s2`,
      title: 'Motion Breakdown',
      duration: dur2,
      backgroundType: palette.bgType,
      backgroundColor: palette.bgAlt,
      backgroundGradient: palette.bgType === 'gradient' ? palette.gradientAlt : undefined,
      transition: motion.transition,
      transitionDuration: 0.55,
      caption: `${steps[0]}, ${steps[1].toLowerCase()}, and ${steps[2].toLowerCase()} with ${metric.delta} impact.`,
      elements: scene2Elements,
    },
    {
      id: `${idBase}-s3`,
      title: 'Action Outro',
      duration: dur3,
      backgroundType: palette.bgType,
      backgroundColor: palette.bg,
      backgroundGradient: palette.bgType === 'gradient' ? palette.gradient : undefined,
      transition: motion.transitionAlt,
      transitionDuration: 0.5,
      caption: `${cta} — fully customizable in every frame.`,
      elements: scene3Elements,
    },
  ];

  // Add a 4th rapid-punch scene on every 3rd template for extra structural variety (3 vs 4 scenes)
  if (globalIdx % 3 === 0) {
    scenes.splice(2, 0, {
      id: `${idBase}-s2b`,
      title: 'Spotlight Metric',
      duration: 2.5,
      backgroundType: palette.bgType,
      backgroundColor: palette.bg,
      backgroundGradient: palette.bgType === 'gradient' ? palette.gradient : undefined,
      transition: 'zoom',
      transitionDuration: 0.4,
      caption: `Verified ${metric.delta} results across modern ${industry.toLowerCase()} workflows.`,
      elements: [
        mkEl(4, 1, {
          type: 'metric',
          label: 'Spotlight Stat',
          x: isVertical ? 10 : 18,
          y: isVertical ? 26 : 22,
          width: isVertical ? 80 : 64,
          height: isVertical ? 36 : 46,
          text: metric.value,
          subtext: `${metric.label} · ${metric.delta}`,
          color: palette.accent,
          bgColor: palette.surface,
          fontSize: 56,
          animation: 'zoom-in',
          delay: 0.1,
          soundFx: makeSfx('sub-riser', 0.6),
        }),
        mkEl(4, 2, {
          type: 'step-badge',
          label: 'Momentum Pill',
          x: isVertical ? 14 : 26,
          y: isVertical ? 66 : 72,
          width: isVertical ? 72 : 48,
          height: 11,
          accentValue: 'PRO',
          text: `${industry} Verified Proof`,
          color: palette.secondary,
          bgColor: palette.surface,
          fontSize: 16,
          animation: 'slide-up',
          delay: 0.3,
        }),
      ],
    });
  }

  return scenes;
}

let cachedAllTemplates: TemplateItem[] | null = null;

/**
 * Generates and caches the complete 500-template library:
 * 6 handcrafted flagship templates + 494 bespoke motion-design blueprints = 500 unique templates
 * (exact 50 templates per category across 10 motion disciplines).
 */
export function getAllMotionTemplates(): TemplateItem[] {
  if (cachedAllTemplates) return cachedAllTemplates;

  // Enrich the 6 flagship templates with motionStyle, industry, accentColor, and captionStyle
  const enrichedFlagship: TemplateItem[] = FLAGSHIP_TEMPLATES.map((tpl, idx) => ({
    ...tpl,
    industry: tpl.industry ?? (idx === 0 ? 'B2B SaaS' : idx === 1 ? 'Consumer Hardware' : idx === 2 ? 'SaaS Growth' : idx === 3 ? 'Fintech' : idx === 4 ? 'STEM Learning' : 'Mobile Apps'),
    motionStyle: tpl.motionStyle ?? MOTION_RECIPES[idx % MOTION_RECIPES.length].style,
    layoutId: tpl.layoutId ?? LAYOUT_IDS[idx % LAYOUT_IDS.length],
    accentColor: tpl.accentColor ?? '#FF5722',
    tags: tpl.tags ?? [tpl.category.toLowerCase(), tpl.aspectRatio, 'flagship'],
    captionStyle: tpl.captionStyle ?? createDefaultCaptionStyle(PALETTE_SYSTEMS[idx % PALETTE_SYSTEMS.length].captionTpl),
  }));

  const generated: TemplateItem[] = [];
  let globalIdx = 1;

  for (let cIdx = 0; cIdx < CATEGORY_SEEDS.length; cIdx++) {
    const seed = CATEGORY_SEEDS[cIdx];
    for (let localIdx = 0; localIdx < seed.count; localIdx++) {
      const prefix = seed.prefixes[localIdx % seed.prefixes.length];
      const subject = seed.subjects[Math.floor(localIdx / seed.prefixes.length) % seed.subjects.length];
      const industry = seed.industries[(localIdx + cIdx * 2) % seed.industries.length];
      const cyclePass = Math.floor(localIdx / (seed.prefixes.length * seed.subjects.length));

      // Guarantee 100% distinct natural human titles without ugly numbering
      const cycleVariants = ['', 'Edition', 'Pro Cut', 'Studio Pack', 'Vol. II'];
      const suffixTag = cyclePass > 0 ? ` ${cycleVariants[cyclePass] ?? `S${cyclePass + 1}`}` : '';
      const name = `${prefix} ${subject}${suffixTag}`.trim();

      const layoutId = seed.preferredLayouts[(localIdx + cIdx) % seed.preferredLayouts.length];
      const aspectRatio = seed.preferredRatios[(localIdx * 3 + cIdx) % seed.preferredRatios.length];
      const palette = PALETTE_SYSTEMS[(globalIdx * 5 + cIdx * 3) % PALETTE_SYSTEMS.length];
      const motion = MOTION_RECIPES[(localIdx + cIdx) % MOTION_RECIPES.length];
      const patternKind = PATTERN_KINDS[(globalIdx * 7 + localIdx) % PATTERN_KINDS.length];
      const graphicShape = GRAPHIC_SHAPES[(globalIdx * 11 + cIdx) % GRAPHIC_SHAPES.length];
      const lucideIcon = LUCIDE_ICON_POOL[(globalIdx * 3 + cIdx) % LUCIDE_ICON_POOL.length];
      const secondaryIcon = LUCIDE_ICON_POOL[(globalIdx * 3 + cIdx + 13) % LUCIDE_ICON_POOL.length];
      const metric = seed.metricPool[(localIdx + cIdx) % seed.metricPool.length];
      const cta = seed.ctaPool[(localIdx + cIdx) % seed.ctaPool.length];
      const checklist = seed.checklistBank[localIdx % seed.checklistBank.length];
      const steps = seed.stepsBank[localIdx % seed.stepsBank.length];
      const comparison = seed.comparisonBank[localIdx % seed.comparisonBank.length];

      const chartValues = [
        deterministicNumber(globalIdx * 3 + 1, 24, 48),
        deterministicNumber(globalIdx * 3 + 2, 42, 68),
        deterministicNumber(globalIdx * 3 + 3, 58, 84),
        deterministicNumber(globalIdx * 3 + 4, 76, 98),
      ];
      const chartLabels = ['Q1', 'Q2', 'Q3', 'Q4'];
      const d1 = deterministicNumber(globalIdx * 5 + 1, 34, 52);
      const d2 = deterministicNumber(globalIdx * 5 + 2, 22, 34);
      const d3 = Math.max(10, 100 - d1 - d2);
      const donutValues = [d1, d2, d3];
      const donutLabels = ['Core', 'Growth', 'New'];

      const scenes = buildScenesForBlueprint({
        globalIdx,
        localIdx,
        category: seed.category,
        name,
        industry,
        aspectRatio,
        layoutId,
        palette,
        motion,
        patternKind,
        graphicShape,
        lucideIcon,
        secondaryIcon,
        metric,
        cta,
        checklist,
        steps,
        comparison,
        chartValues,
        chartLabels,
        donutValues,
        donutLabels,
      });

      const durationSec = Number(
        scenes.reduce((sum, s) => sum + s.duration, 0).toFixed(1)
      );

      generated.push({
        id: `tpl-mg-${String(globalIdx).padStart(3, '0')}`,
        name,
        category: seed.category,
        industry,
        motionStyle: motion.style,
        layoutId,
        accentColor: palette.accent,
        tags: [
          seed.category.toLowerCase(),
          industry.toLowerCase(),
          motion.style.toLowerCase(),
          layoutId.replace(/-/g, ' '),
          aspectRatio,
        ],
        description: `${motion.style} ${industry.toLowerCase()} motion template featuring ${scenes.length} editable scenes, ${palette.captionTpl.replace('-', ' ')} captions, and synced foley.`,
        aspectRatio,
        thumbnailUrl: '',
        durationSec,
        sceneCount: scenes.length,
        audioTrackId: palette.audioTrackId,
        captionStyle: createDefaultCaptionStyle(palette.captionTpl),
        scenes,
      });

      globalIdx += 1;
    }
  }

  // Interleave flagship + diverse categories cleanly so Page 1 showcases rich variety across disciplines!
  const interleaved: TemplateItem[] = [...enrichedFlagship];
  const byCategory = new Map<TemplateCategory, TemplateItem[]>();
  for (const cat of TEMPLATE_CATEGORIES) byCategory.set(cat, []);
  for (const item of generated) {
    byCategory.get(item.category)!.push(item);
  }
  const maxLen = Math.max(...Array.from(byCategory.values()).map((arr) => arr.length));
  for (let i = 0; i < maxLen; i++) {
    for (const cat of TEMPLATE_CATEGORIES) {
      const item = byCategory.get(cat)![i];
      if (item) interleaved.push(item);
    }
  }

  cachedAllTemplates = interleaved;
  return cachedAllTemplates;
}

export interface TemplateSearchParams {
  category?: 'All' | TemplateCategory;
  aspectRatio?: 'All' | AspectRatio;
  motionStyle?: 'All' | TemplateMotionStyle;
  query?: string;
  onlyStarred?: boolean;
  starredIds?: Set<string>;
  page?: number;
  pageSize?: number;
}

export function searchMotionTemplates(params: TemplateSearchParams) {
  const all = getAllMotionTemplates();
  const q = (params.query ?? '').trim().toLowerCase();
  const pageSize = Math.max(1, params.pageSize ?? 18);

  const filtered = all.filter((tpl) => {
    if (params.category && params.category !== 'All' && tpl.category !== params.category) {
      return false;
    }
    if (params.aspectRatio && params.aspectRatio !== 'All' && tpl.aspectRatio !== params.aspectRatio) {
      return false;
    }
    if (params.motionStyle && params.motionStyle !== 'All' && tpl.motionStyle !== params.motionStyle) {
      return false;
    }
    if (params.onlyStarred && params.starredIds && !params.starredIds.has(tpl.id)) {
      return false;
    }
    if (!q) return true;
    return (
      tpl.name.toLowerCase().includes(q) ||
      tpl.description.toLowerCase().includes(q) ||
      tpl.category.toLowerCase().includes(q) ||
      (tpl.industry?.toLowerCase().includes(q) ?? false) ||
      (tpl.motionStyle?.toLowerCase().includes(q) ?? false) ||
      (tpl.tags?.some((tag) => tag.includes(q)) ?? false)
    );
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.max(1, Math.min(totalPages, params.page ?? 1));
  const start = (safePage - 1) * pageSize;

  return {
    items: filtered.slice(start, start + pageSize),
    totalFiltered: filtered.length,
    totalCatalog: all.length,
    page: safePage,
    totalPages,
  };
}

export function getTemplateCategoryCounts(): Record<TemplateCategory, number> {
  const all = getAllMotionTemplates();
  const counts = {} as Record<TemplateCategory, number>;
  for (const cat of TEMPLATE_CATEGORIES) counts[cat] = 0;
  for (const tpl of all) {
    counts[tpl.category] = (counts[tpl.category] ?? 0) + 1;
  }
  return counts;
}
