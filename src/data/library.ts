import type { AudioTrack, SocialExportPreset } from '../types/studio';

export const GENERATED_MEDIA = {
  saasExplainer: '/src/assets/images/tpl_saas_explainer_1795953680281.jpg',
  productLaunch: '/src/assets/images/tpl_product_launch_1795953682339.jpg',
  howtoSteps: '/src/assets/images/tpl_howto_steps_1795953681814.jpg',
  fintechStory: '/src/assets/images/tpl_fintech_story_1795953679530.jpg',
  eduConcept: '/src/assets/images/tpl_edu_concept_1795953682449.jpg',
} as const;

export const BACKGROUND_PRESETS: Array<{
  id: string;
  name: string;
  type: 'solid' | 'gradient';
  color: string;
  gradient?: string;
}> = [
  { id: 'bg-graphite', name: 'Studio Graphite', type: 'solid', color: '#14171F' },
  {
    id: 'bg-slate-glow',
    name: 'Slate Depth',
    type: 'gradient',
    color: '#14171F',
    gradient: 'linear-gradient(135deg, #12151C 0%, #1F2533 100%)',
  },
  {
    id: 'bg-warm-ink',
    name: 'Warm Ink',
    type: 'gradient',
    color: '#1A1615',
    gradient: 'linear-gradient(145deg, #1B1614 0%, #2D211D 100%)',
  },
  {
    id: 'bg-forest-slate',
    name: 'Deep Pine',
    type: 'gradient',
    color: '#121C1A',
    gradient: 'linear-gradient(145deg, #101A17 0%, #1C2E28 100%)',
  },
  {
    id: 'bg-paper',
    name: 'Editorial Ivory',
    type: 'solid',
    color: '#F3EFE7',
  },
  {
    id: 'bg-midnight',
    name: 'Midnight Navy',
    type: 'gradient',
    color: '#0E1525',
    gradient: 'linear-gradient(160deg, #0C1322 0%, #1A2847 100%)',
  },
];

export const COLOR_SWATCHES = [
  '#F4F6F8',
  '#FF5722',
  '#F59E0B',
  '#10B981',
  '#38BDF8',
  '#E5DEC9',
  '#14171F',
  '#9AA3B2',
];

export const AUDIO_TRACKS: AudioTrack[] = [
  {
    id: 'track-upbeat-tech',
    title: 'Pulse Forward',
    mood: 'Upbeat Product',
    bpm: 118,
    durationLabel: '0:45 loop',
    notes: [261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 293.66, 392.0],
    waveform: [0.35, 0.72, 0.54, 0.88, 0.62, 0.94, 0.48, 0.8, 0.56, 0.9, 0.7, 0.45, 0.76, 0.92, 0.6, 0.84, 0.5, 0.68, 0.95, 0.58, 0.74, 0.42, 0.66, 0.38],
  },
  {
    id: 'track-warm-studio',
    title: 'Warm Marimba Cut',
    mood: 'Friendly How-To',
    bpm: 104,
    durationLabel: '1:00 loop',
    notes: [220.0, 277.18, 329.63, 440.0, 329.63, 277.18, 246.94, 329.63],
    waveform: [0.28, 0.52, 0.68, 0.44, 0.76, 0.62, 0.82, 0.48, 0.64, 0.72, 0.5, 0.85, 0.58, 0.66, 0.42, 0.78, 0.6, 0.52, 0.74, 0.46, 0.68, 0.54, 0.4, 0.32],
  },
  {
    id: 'track-minimal-beat',
    title: 'Clean Frame Groove',
    mood: 'Modern SaaS',
    bpm: 112,
    durationLabel: '0:50 loop',
    notes: [196.0, 246.94, 293.66, 392.0, 329.63, 293.66, 246.94, 220.0],
    waveform: [0.42, 0.86, 0.32, 0.78, 0.92, 0.4, 0.84, 0.52, 0.96, 0.36, 0.8, 0.62, 0.88, 0.44, 0.72, 0.9, 0.38, 0.76, 0.58, 0.86, 0.48, 0.64, 0.42, 0.3],
  },
  {
    id: 'track-cinematic-rise',
    title: 'Launch Horizon',
    mood: 'Keynote Reveal',
    bpm: 96,
    durationLabel: '1:10 loop',
    notes: [174.61, 220.0, 261.63, 349.23, 329.63, 261.63, 220.0, 293.66],
    waveform: [0.22, 0.34, 0.46, 0.52, 0.64, 0.72, 0.82, 0.9, 0.96, 0.88, 0.76, 0.68, 0.74, 0.86, 0.94, 0.82, 0.7, 0.6, 0.52, 0.66, 0.78, 0.58, 0.44, 0.3],
  },
  {
    id: 'track-lofi-focus',
    title: 'Velvet Lo-Fi Study',
    mood: 'Calm Documentary',
    bpm: 86,
    durationLabel: '1:15 loop',
    notes: [164.81, 207.65, 246.94, 329.63, 293.66, 246.94, 220.0, 246.94],
    waveform: [0.3, 0.44, 0.58, 0.42, 0.62, 0.5, 0.66, 0.46, 0.54, 0.68, 0.48, 0.6, 0.52, 0.64, 0.44, 0.58, 0.5, 0.62, 0.46, 0.56, 0.42, 0.5, 0.38, 0.32],
  },
  {
    id: 'track-kinetic-spark',
    title: 'Kinetic Sprint',
    mood: 'High-Energy Reels',
    bpm: 126,
    durationLabel: '0:40 loop',
    notes: [293.66, 369.99, 440.0, 587.33, 493.88, 440.0, 369.99, 440.0],
    waveform: [0.52, 0.9, 0.48, 0.96, 0.64, 0.88, 0.56, 0.94, 0.72, 0.86, 0.54, 0.98, 0.68, 0.84, 0.6, 0.92, 0.58, 0.9, 0.7, 0.88, 0.52, 0.82, 0.62, 0.48],
  },
  {
    id: 'track-ambient-glass',
    title: 'Crystal Architecture',
    mood: 'Minimal AI / Tech',
    bpm: 92,
    durationLabel: '1:20 loop',
    notes: [196.0, 261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66],
    waveform: [0.24, 0.38, 0.52, 0.64, 0.58, 0.48, 0.62, 0.74, 0.68, 0.56, 0.46, 0.6, 0.72, 0.66, 0.54, 0.44, 0.58, 0.68, 0.62, 0.5, 0.42, 0.52, 0.4, 0.28],
  },
  {
    id: 'track-editorial-pulse',
    title: 'Newsroom Cadence',
    mood: 'Crisp Data Story',
    bpm: 110,
    durationLabel: '0:55 loop',
    notes: [220.0, 261.63, 329.63, 392.0, 329.63, 293.66, 261.63, 329.63],
    waveform: [0.4, 0.74, 0.48, 0.82, 0.54, 0.78, 0.46, 0.86, 0.6, 0.76, 0.48, 0.84, 0.58, 0.72, 0.5, 0.88, 0.54, 0.78, 0.46, 0.8, 0.52, 0.7, 0.44, 0.36],
  },
];

export const SOCIAL_EXPORT_PRESETS: SocialExportPreset[] = [
  {
    id: 'tiktok-reels',
    platform: 'TikTok & Instagram Reels',
    label: 'Vertical 9:16',
    aspectRatio: '9:16',
    recommendedResolution: '1080p',
    recommendedFps: 30,
    maxDurationLabel: 'Up to 90s',
    safeZoneHint: 'Keeps bottom 20% and right action column clear of platform overlays.',
    defaultHashtags: '#explainervideo #productdemo #madewithkinocraft',
  },
  {
    id: 'youtube-shorts',
    platform: 'YouTube Shorts',
    label: 'Shorts 9:16',
    aspectRatio: '9:16',
    recommendedResolution: '1080p',
    recommendedFps: 60,
    maxDurationLabel: 'Up to 60s',
    safeZoneHint: 'Optimized 60fps smooth motion for vertical discovery feeds.',
    defaultHashtags: '#shorts #howto #explainer',
  },
  {
    id: 'youtube-landscape',
    platform: 'YouTube & Website Embed',
    label: 'Widescreen 16:9',
    aspectRatio: '16:9',
    recommendedResolution: '1080p',
    recommendedFps: 30,
    maxDurationLabel: 'Unlimited',
    safeZoneHint: 'Full-width widescreen framing ideal for product landing pages.',
    defaultHashtags: '#productwalkthrough #saas #explainer',
  },
  {
    id: 'instagram-square',
    platform: 'LinkedIn & X Feed',
    label: 'Square 1:1',
    aspectRatio: '1:1',
    recommendedResolution: '1080p',
    recommendedFps: 30,
    maxDurationLabel: 'Up to 2 min',
    safeZoneHint: 'Balanced square footprint for desktop and mobile timelines.',
    defaultHashtags: '#productupdate #startup #video',
  },
  {
    id: 'instagram-portrait',
    platform: 'Instagram & Facebook Feed',
    label: 'Portrait 4:5',
    aspectRatio: '4:5',
    recommendedResolution: '1080p',
    recommendedFps: 30,
    maxDurationLabel: 'Up to 60s',
    safeZoneHint: 'Maximizes vertical screen real estate inside standard social feeds.',
    defaultHashtags: '#design #storytelling #explainer',
  },
];
