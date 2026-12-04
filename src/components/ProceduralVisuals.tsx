import { icons } from 'lucide-react';
import type { GraphicShapeKind, PatternVisualKind } from '../types/studio';

/**
 * Renders ANY of the 1,638 real hand-crafted vector icons from lucide-react by name.
 */
export function LucideIconRenderer({
  name,
  color = '#FF5722',
  strokeWidth = 1.9,
  className = 'w-8 h-8',
}: {
  name?: string;
  color?: string;
  strokeWidth?: number;
  className?: string;
}) {
  const IconComp =
    (name && (icons as Record<string, typeof icons.Sparkles>)[name]) || icons.Sparkles;
  return (
    <IconComp
      color={color}
      strokeWidth={strokeWidth}
      className={className}
      aria-hidden="true"
    />
  );
}

/**
 * Renders 30 distinct parametric SVG explainer shapes (arrows, speech bubbles,
 * starbursts, shields, ribbons, brackets, reticles, seals, frames, connectors).
 */
export function GraphicShapeSvg({
  kind,
  color = '#FF5722',
  secondaryColor = '#F4F6F8',
  className = 'w-full h-full',
}: {
  kind: GraphicShapeKind;
  color?: string;
  secondaryColor?: string;
  className?: string;
}) {
  switch (kind) {
    case 'arrow-right':
      return (
        <svg viewBox="0 0 120 44" className={className} aria-hidden="true">
          <path d="M8 22H102M86 8L108 22L86 36" fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'arrow-curved':
      return (
        <svg viewBox="0 0 120 64" className={className} aria-hidden="true">
          <path d="M12 52C28 14 74 10 104 28M90 14L108 30L88 38" fill="none" stroke={color} strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'arrow-double':
      return (
        <svg viewBox="0 0 120 44" className={className} aria-hidden="true">
          <path d="M22 10L8 22L22 34M98 10L112 22L98 34M12 22H108" fill="none" stroke={color} strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'arrow-zigzag':
      return (
        <svg viewBox="0 0 120 56" className={className} aria-hidden="true">
          <path d="M8 46L36 22L58 36L104 12M88 10L108 10L100 28" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'arrow-loop':
      return (
        <svg viewBox="0 0 120 64" className={className} aria-hidden="true">
          <path d="M10 44C36 52 56 12 40 12C24 12 42 52 104 28M88 18L108 28L92 42" fill="none" stroke={color} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'speech-bubble':
      return (
        <svg viewBox="0 0 120 84" className={className} aria-hidden="true">
          <path d="M16 12H104C110 12 114 16 114 22V54C114 60 110 64 104 64H44L22 78V64H16C10 64 6 60 6 54V22C6 16 10 12 16 12Z" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="4" strokeLinejoin="round" />
          <line x1="24" y1="32" x2="92" y2="32" stroke={secondaryColor} strokeWidth="4" strokeLinecap="round" opacity="0.7" />
          <line x1="24" y1="46" x2="68" y2="46" stroke={secondaryColor} strokeWidth="4" strokeLinecap="round" opacity="0.45" />
        </svg>
      );
    case 'thought-bubble':
      return (
        <svg viewBox="0 0 120 84" className={className} aria-hidden="true">
          <path d="M32 58H90C101 58 110 49 110 38C110 28 102 20 92 20C89 11 80 6 70 6C59 6 50 13 48 22C45 20 41 19 37 19C24 19 14 29 14 41C14 51 22 58 32 58Z" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="3.5" />
          <circle cx="24" cy="69" r="5" fill={color} />
          <circle cx="13" cy="77" r="3" fill={color} />
        </svg>
      );
    case 'starburst':
      return (
        <svg viewBox="0 0 88 88" className={className} aria-hidden="true">
          <polygon points="44,4 53,24 74,14 64,35 84,44 64,53 74,74 53,64 44,84 35,64 14,74 24,53 4,44 24,35 14,14 35,24" fill={color} fillOpacity="0.2" stroke={color} strokeWidth="3" strokeLinejoin="round" />
          <circle cx="44" cy="44" r="10" fill={color} />
        </svg>
      );
    case 'shield-crest':
      return (
        <svg viewBox="0 0 88 96" className={className} aria-hidden="true">
          <path d="M44 6L78 18V46C78 68 62 82 44 90C26 82 10 68 10 46V18L44 6Z" fill={color} fillOpacity="0.18" stroke={color} strokeWidth="4" strokeLinejoin="round" />
          <path d="M30 48L40 58L60 36" fill="none" stroke={secondaryColor} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'hexagon':
      return (
        <svg viewBox="0 0 88 88" className={className} aria-hidden="true">
          <polygon points="44,6 78,25 78,63 44,82 10,63 10,25" fill={color} fillOpacity="0.18" stroke={color} strokeWidth="4" strokeLinejoin="round" />
          <polygon points="44,20 64,31 64,57 44,68 24,57 24,31" fill="none" stroke={secondaryColor} strokeWidth="2" opacity="0.5" />
        </svg>
      );
    case 'octagon':
      return (
        <svg viewBox="0 0 88 88" className={className} aria-hidden="true">
          <polygon points="28,8 60,8 80,28 80,60 60,80 28,80 8,60 8,28" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="4" strokeLinejoin="round" />
          <circle cx="44" cy="44" r="14" fill="none" stroke={color} strokeWidth="3" />
        </svg>
      );
    case 'diamond':
      return (
        <svg viewBox="0 0 88 88" className={className} aria-hidden="true">
          <polygon points="44,6 82,44 44,82 6,44" fill={color} fillOpacity="0.2" stroke={color} strokeWidth="4" strokeLinejoin="round" />
          <polygon points="44,22 66,44 44,66 22,44" fill={color} />
        </svg>
      );
    case 'ribbon-banner':
      return (
        <svg viewBox="0 0 140 52" className={className} aria-hidden="true">
          <polygon points="6,14 26,14 26,44 6,44 16,29" fill={color} opacity="0.65" />
          <polygon points="134,14 114,14 114,44 134,44 124,29" fill={color} opacity="0.65" />
          <rect x="22" y="8" width="96" height="32" rx="6" fill={color} />
        </svg>
      );
    case 'seal-check':
      return (
        <svg viewBox="0 0 88 88" className={className} aria-hidden="true">
          <circle cx="44" cy="44" r="34" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="3.5" strokeDasharray="7 4" />
          <circle cx="44" cy="44" r="24" fill={color} />
          <path d="M33 44L41 52L56 36" fill="none" stroke="#FFFFFF" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'warning-tri':
      return (
        <svg viewBox="0 0 92 84" className={className} aria-hidden="true">
          <path d="M46 8L84 74H8L46 8Z" fill={color} fillOpacity="0.18" stroke={color} strokeWidth="4" strokeLinejoin="round" />
          <line x1="46" y1="31" x2="46" y2="52" stroke={color} strokeWidth="5" strokeLinecap="round" />
          <circle cx="46" cy="62" r="3.5" fill={color} />
        </svg>
      );
    case 'spark-cluster':
      return (
        <svg viewBox="0 0 88 88" className={className} aria-hidden="true">
          <path d="M44 8L50 34L76 40L50 46L44 72L38 46L12 40L38 34Z" fill={color} />
          <path d="M72 10L75 20L85 23L75 26L72 36L69 26L59 23L69 20Z" fill={secondaryColor} opacity="0.85" />
          <circle cx="20" cy="68" r="5" fill={color} opacity="0.65" />
        </svg>
      );
    case 'corner-frame':
      return (
        <svg viewBox="0 0 120 76" className={className} aria-hidden="true">
          <path d="M8 26V8H26M94 8H112V26M112 50V68H94M26 68H8V50" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'underline-swoosh':
      return (
        <svg viewBox="0 0 140 28" className={className} aria-hidden="true">
          <path d="M6 20C44 6 96 6 134 16" fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" />
          <path d="M26 24C64 16 102 15 124 21" fill="none" stroke={secondaryColor} strokeWidth="2.5" strokeLinecap="round" opacity="0.55" />
        </svg>
      );
    case 'squiggle-wave':
      return (
        <svg viewBox="0 0 140 36" className={className} aria-hidden="true">
          <path d="M6 18Q18 4 30 18T54 18T78 18T102 18T126 18" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" />
        </svg>
      );
    case 'target-reticle':
      return (
        <svg viewBox="0 0 88 88" className={className} aria-hidden="true">
          <circle cx="44" cy="44" r="32" fill="none" stroke={color} strokeWidth="3.5" />
          <circle cx="44" cy="44" r="18" fill="none" stroke={color} strokeWidth="3" opacity="0.7" />
          <circle cx="44" cy="44" r="6" fill={color} />
          <path d="M44 4V16M44 72V84M4 44H16M72 44H84" stroke={secondaryColor} strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case 'play-tri':
      return (
        <svg viewBox="0 0 88 88" className={className} aria-hidden="true">
          <circle cx="44" cy="44" r="36" fill={color} fillOpacity="0.2" stroke={color} strokeWidth="4" />
          <polygon points="36,28 64,44 36,60" fill={color} />
        </svg>
      );
    case 'map-pin':
      return (
        <svg viewBox="0 0 80 96" className={className} aria-hidden="true">
          <path d="M40 8C22 8 10 21 10 38C10 60 40 88 40 88C40 88 70 60 70 38C70 21 58 8 40 8Z" fill={color} fillOpacity="0.2" stroke={color} strokeWidth="4" />
          <circle cx="40" cy="38" r="11" fill={color} />
        </svg>
      );
    case 'bookmark-tag':
      return (
        <svg viewBox="0 0 76 96" className={className} aria-hidden="true">
          <path d="M14 10H62V86L38 68L14 86V10Z" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="4" strokeLinejoin="round" />
        </svg>
      );
    case 'bracket-pair':
      return (
        <svg viewBox="0 0 120 76" className={className} aria-hidden="true">
          <path d="M32 10H16V66H32M88 10H104V66H88" fill="none" stroke={color} strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="60" cy="38" r="6" fill={color} opacity="0.6" />
        </svg>
      );
    case 'pill-capsule':
      return (
        <svg viewBox="0 0 140 44" className={className} aria-hidden="true">
          <rect x="6" y="6" width="128" height="32" rx="16" fill={color} fillOpacity="0.18" stroke={color} strokeWidth="4" />
          <circle cx="24" cy="22" r="6" fill={color} />
          <line x1="38" y1="22" x2="112" y2="22" stroke={secondaryColor} strokeWidth="4" strokeLinecap="round" opacity="0.7" />
        </svg>
      );
    case 'dotted-arc':
      return (
        <svg viewBox="0 0 120 60" className={className} aria-hidden="true">
          <path d="M12 50A52 52 0 0 1 108 50" fill="none" stroke={color} strokeWidth="5" strokeDasharray="8 8" strokeLinecap="round" />
          <circle cx="12" cy="50" r="6" fill={color} />
          <circle cx="108" cy="50" r="6" fill={secondaryColor} />
        </svg>
      );
    case 'step-chevron':
      return (
        <svg viewBox="0 0 140 48" className={className} aria-hidden="true">
          <polygon points="8,8 48,8 62,24 48,40 8,40 22,24" fill={color} opacity="0.4" />
          <polygon points="48,8 88,8 102,24 88,40 48,40 62,24" fill={color} opacity="0.7" />
          <polygon points="88,8 124,8 136,24 124,40 88,40 102,24" fill={color} />
        </svg>
      );
    case 'crown-badge':
      return (
        <svg viewBox="0 0 96 76" className={className} aria-hidden="true">
          <path d="M10 60L18 22L36 38L48 14L60 38L78 22L86 60H10Z" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="4" strokeLinejoin="round" />
          <rect x="12" y="64" width="72" height="6" rx="3" fill={color} />
        </svg>
      );
    case 'lightning-flash':
      return (
        <svg viewBox="0 0 76 96" className={className} aria-hidden="true">
          <polygon points="44,6 12,54 36,54 28,90 64,40 40,40" fill={color} fillOpacity="0.25" stroke={color} strokeWidth="4" strokeLinejoin="round" />
        </svg>
      );
    case 'infinity-loop':
      return (
        <svg viewBox="0 0 140 64" className={className} aria-hidden="true">
          <path d="M36 16C52 16 62 48 84 48C104 48 118 40 118 32C118 24 104 16 84 16C62 16 52 48 36 48C18 48 12 40 12 32C12 24 18 16 36 16Z" fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" />
        </svg>
      );
  }
}

/**
 * Deterministic seeded PRNG for generative vector visuals so each seed renders a
 * distinct, stable editorial artwork.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Renders 20 genuinely different generative SVG artwork engines parameterized by seed
 * so every procedural visual asset in the library is visibly distinct.
 */
export function ProceduralSceneSvg({
  kind,
  seed = 1,
  color = '#FF5722',
  secondaryColor = '#38BDF8',
  bgColor = '#141821',
  className = 'w-full h-full',
}: {
  kind: PatternVisualKind;
  seed?: number;
  color?: string;
  secondaryColor?: string;
  bgColor?: string;
  className?: string;
}) {
  const rand = mulberry32(seed * 7919 + kind.length * 131);

  switch (kind) {
    case 'constellation': {
      const pts = Array.from({ length: 12 }, () => ({
        x: 14 + rand() * 132,
        y: 12 + rand() * 76,
        r: 2 + rand() * 3.2,
      }));
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          {pts.map((p, i) => {
            const next = pts[(i + 1) % pts.length];
            const far = pts[(i + 3) % pts.length];
            return (
              <g key={i}>
                <line x1={p.x} y1={p.y} x2={next.x} y2={next.y} stroke={color} strokeOpacity="0.4" strokeWidth="1" />
                {i % 2 === 0 && (
                  <line x1={p.x} y1={p.y} x2={far.x} y2={far.y} stroke={secondaryColor} strokeOpacity="0.25" strokeWidth="0.8" />
                )}
                <circle cx={p.x} cy={p.y} r={p.r} fill={i % 3 === 0 ? color : secondaryColor} />
              </g>
            );
          })}
        </svg>
      );
    }

    case 'topography': {
      const cx = 45 + rand() * 70;
      const cy = 28 + rand() * 44;
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          {[1, 2, 3, 4, 5, 6].map((ring) => {
            const rx = ring * (11 + rand() * 5);
            const ry = ring * (7 + rand() * 3);
            const rot = Math.round((rand() - 0.5) * 40);
            return (
              <ellipse
                key={ring}
                cx={cx}
                cy={cy}
                rx={rx}
                ry={ry}
                transform={`rotate(${rot} ${cx} ${cy})`}
                fill="none"
                stroke={ring % 2 === 0 ? color : secondaryColor}
                strokeOpacity={0.18 + ring * 0.08}
                strokeWidth="1.3"
              />
            );
          })}
        </svg>
      );
    }

    case 'circuit-board': {
      const traces = Array.from({ length: 8 }, (_, idx) => {
        const y1 = 12 + idx * 11;
        const midX = 30 + rand() * 80;
        const y2 = Math.max(8, Math.min(92, y1 + (rand() > 0.5 ? 12 : -12)));
        return { y1, midX, y2 };
      });
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          {traces.map((tr, i) => (
            <g key={i}>
              <path
                d={`M0 ${tr.y1}H${tr.midX}L${tr.midX + 12} ${tr.y2}H160`}
                fill="none"
                stroke={i % 2 === 0 ? color : secondaryColor}
                strokeOpacity="0.45"
                strokeWidth="1.5"
              />
              <circle cx={tr.midX} cy={tr.y1} r="2.8" fill={i % 2 === 0 ? color : secondaryColor} />
            </g>
          ))}
        </svg>
      );
    }

    case 'soundwave': {
      const bars = Array.from({ length: 24 }, (_, idx) => {
        const dist = Math.abs(idx - 11.5) / 12;
        const h = Math.max(8, (1 - dist * 0.72) * (30 + rand() * 54));
        return h;
      });
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          {bars.map((h, i) => (
            <rect
              key={i}
              x={8 + i * 6.2}
              y={50 - h / 2}
              width="3.6"
              height={h}
              rx="1.8"
              fill={i % 3 === 0 ? color : secondaryColor}
              fillOpacity={0.45 + (h / 90) * 0.55}
            />
          ))}
        </svg>
      );
    }

    case 'prism-rays': {
      const px = 42 + rand() * 30;
      const spread = 14 + rand() * 22;
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          <line x1="0" y1="54" x2={px} y2="48" stroke="#F4F6F8" strokeWidth="3" strokeOpacity="0.7" />
          {[0, 1, 2, 3, 4].map((ray) => (
            <polygon
              key={ray}
              points={`${px + 14},48 160,${14 + ray * spread} 160,${26 + ray * spread}`}
              fill={ray % 2 === 0 ? color : secondaryColor}
              fillOpacity={0.22 + ray * 0.1}
            />
          ))}
          <polygon points={`${px},20 ${px + 28},74 ${px - 18},74`} fill={bgColor} stroke="#F4F6F8" strokeWidth="2.5" />
        </svg>
      );
    }

    case 'hex-hive': {
      const cols = 6;
      const rows = 4;
      const cells = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = 18 + c * 26 + (r % 2) * 13;
          const y = 16 + r * 22;
          const lit = rand() > 0.65;
          cells.push({ x, y, lit, alt: rand() > 0.5 });
        }
      }
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          {cells.map((cell, i) => (
            <polygon
              key={i}
              points={`${cell.x},${cell.y - 10} ${cell.x + 9},${cell.y - 5} ${cell.x + 9},${cell.y + 5} ${cell.x},${cell.y + 10} ${cell.x - 9},${cell.y + 5} ${cell.x - 9},${cell.y - 5}`}
              fill={cell.lit ? (cell.alt ? color : secondaryColor) : 'none'}
              fillOpacity={cell.lit ? 0.32 : 0}
              stroke={cell.lit ? color : '#F4F6F8'}
              strokeOpacity={cell.lit ? 0.8 : 0.14}
              strokeWidth="1.2"
            />
          ))}
        </svg>
      );
    }

    case 'mountain-layers': {
      const layers = [0, 1, 2].map((l) => {
        const baseY = 48 + l * 16;
        const p1 = baseY - 12 - rand() * 24;
        const p2 = baseY - 6 - rand() * 20;
        const p3 = baseY - 16 - rand() * 22;
        return `M0 100 L0 ${baseY} L42 ${p1} L84 ${p2} L124 ${p3} L160 ${baseY - 4} L160 100 Z`;
      });
      const sunX = 28 + rand() * 104;
      const sunY = 18 + rand() * 22;
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          <circle cx={sunX} cy={sunY} r={10 + rand() * 8} fill={color} fillOpacity="0.85" />
          <path d={layers[0]} fill={secondaryColor} fillOpacity="0.22" />
          <path d={layers[1]} fill={color} fillOpacity="0.32" />
          <path d={layers[2]} fill={color} fillOpacity="0.65" />
        </svg>
      );
    }

    case 'radar-sweep': {
      const sweepAngle = Math.round(rand() * 360);
      const blips = Array.from({ length: 6 }, () => ({
        x: 34 + rand() * 92,
        y: 16 + rand() * 68,
      }));
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          {[14, 28, 42].map((r) => (
            <circle key={r} cx="80" cy="50" r={r} fill="none" stroke={color} strokeOpacity="0.28" strokeWidth="1.2" />
          ))}
          <line x1="80" y1="6" x2="80" y2="94" stroke={color} strokeOpacity="0.18" />
          <line x1="20" y1="50" x2="140" y2="50" stroke={color} strokeOpacity="0.18" />
          <path
            d="M80 50 L122 50 A42 42 0 0 0 108 18 Z"
            fill={color}
            fillOpacity="0.35"
            transform={`rotate(${sweepAngle} 80 50)`}
          />
          {blips.map((b, i) => (
            <circle key={i} cx={b.x} cy={b.y} r="2.5" fill={i % 2 === 0 ? color : secondaryColor} />
          ))}
        </svg>
      );
    }

    case 'dna-helix': {
      const phase = rand() * Math.PI * 2;
      const rungs = Array.from({ length: 14 }, (_, i) => {
        const x = 10 + i * 10.8;
        const y1 = 50 + Math.sin(i * 0.55 + phase) * 26;
        const y2 = 50 - Math.sin(i * 0.55 + phase) * 26;
        return { x, y1, y2 };
      });
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          {rungs.map((r, i) => (
            <g key={i}>
              <line x1={r.x} y1={r.y1} x2={r.x} y2={r.y2} stroke="#F4F6F8" strokeOpacity="0.22" strokeWidth="1.4" />
              <circle cx={r.x} cy={r.y1} r="3.2" fill={color} />
              <circle cx={r.x} cy={r.y2} r="3.2" fill={secondaryColor} />
            </g>
          ))}
        </svg>
      );
    }

    case 'ribbon-flow': {
      const c1 = 15 + rand() * 70;
      const c2 = 15 + rand() * 70;
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          {[0, 1, 2, 3, 4].map((idx) => (
            <path
              key={idx}
              d={`M-10 ${22 + idx * 14} C 48 ${c1 + idx * 5}, 110 ${c2 - idx * 5}, 170 ${28 + idx * 12}`}
              fill="none"
              stroke={idx % 2 === 0 ? color : secondaryColor}
              strokeWidth={4 - idx * 0.5}
              strokeOpacity={0.3 + idx * 0.14}
            />
          ))}
        </svg>
      );
    }

    case 'grid-perspective': {
      const horizon = 28 + rand() * 24;
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          <line x1="0" y1={horizon} x2="160" y2={horizon} stroke={color} strokeWidth="2" />
          {[1, 2, 3, 4, 5].map((h) => {
            const y = horizon + Math.pow(h / 5, 1.7) * (100 - horizon);
            return <line key={h} x1="0" y1={y} x2="160" y2={y} stroke={color} strokeOpacity="0.35" strokeWidth="1" />;
          })}
          {[-60, -30, 0, 30, 60, 90, 120, 150, 180, 220].map((bx, i) => (
            <line key={i} x1="80" y1={horizon} x2={bx} y2="100" stroke={secondaryColor} strokeOpacity="0.3" strokeWidth="1" />
          ))}
        </svg>
      );
    }

    case 'molecular-graph': {
      const nodes = Array.from({ length: 7 }, (_, i) => ({
        x: 24 + (i % 4) * 36 + (rand() - 0.5) * 14,
        y: 26 + Math.floor(i / 4) * 44 + (rand() - 0.5) * 14,
        r: 6 + rand() * 6,
      }));
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          {nodes.map((n, i) =>
            i > 0 ? (
              <line
                key={`e-${i}`}
                x1={nodes[i - 1].x}
                y1={nodes[i - 1].y}
                x2={n.x}
                y2={n.y}
                stroke={secondaryColor}
                strokeOpacity="0.45"
                strokeWidth="2"
              />
            ) : null
          )}
          {nodes.map((n, i) => (
            <circle
              key={`n-${i}`}
              cx={n.x}
              cy={n.y}
              r={n.r}
              fill={i % 2 === 0 ? color : secondaryColor}
              fillOpacity="0.28"
              stroke={i % 2 === 0 ? color : secondaryColor}
              strokeWidth="2"
            />
          ))}
        </svg>
      );
    }

    case 'arch-portal': {
      const count = 4 + Math.floor(rand() * 3);
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          {Array.from({ length: count }, (_, idx) => {
            const w = 110 - idx * 18;
            const x = (160 - w) / 2;
            const y = 12 + idx * 9;
            return (
              <path
                key={idx}
                d={`M${x} 100 V${y + w / 2} A${w / 2} ${w / 2} 0 0 1 ${x + w} ${y + w / 2} V100`}
                fill={idx % 2 === 0 ? color : secondaryColor}
                fillOpacity={0.14 + idx * 0.1}
                stroke={idx % 2 === 0 ? color : secondaryColor}
                strokeWidth="1.8"
              />
            );
          })}
        </svg>
      );
    }

    case 'dot-halftone': {
      const focusX = 30 + rand() * 100;
      const focusY = 20 + rand() * 60;
      const dots = [];
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 11; c++) {
          const x = 14 + c * 13.2;
          const y = 12 + r * 12.6;
          const dist = Math.hypot(x - focusX, y - focusY);
          const rad = Math.max(1.1, 5.2 - dist / 24);
          dots.push({ x, y, rad, close: dist < 48 });
        }
      }
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          {dots.map((d, i) => (
            <circle
              key={i}
              cx={d.x}
              cy={d.y}
              r={d.rad}
              fill={d.close ? color : secondaryColor}
              fillOpacity={d.close ? 0.85 : 0.35}
            />
          ))}
        </svg>
      );
    }

    case 'iso-grid': {
      const shift = Math.round(rand() * 20);
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          <g stroke={color} strokeOpacity="0.28" strokeWidth="1">
            {[0, 20, 40, 60, 80, 100, 120, 140, 160].map((x) => (
              <line key={`a-${x}`} x1={x} y1="0" x2={x - 50 + shift} y2="100" />
            ))}
            {[0, 20, 40, 60, 80, 100, 120, 140, 160].map((x) => (
              <line key={`b-${x}`} x1={x} y1="0" x2={x + 50 - shift} y2="100" />
            ))}
          </g>
          <polygon points={`${70 + shift},16 ${106 + shift},34 ${70 + shift},52 ${34 + shift},34`} fill={color} fillOpacity="0.32" stroke={color} strokeWidth="1.6" />
          <polygon points={`${34 + shift},34 ${70 + shift},52 ${70 + shift},82 ${34 + shift},64`} fill={secondaryColor} fillOpacity="0.2" stroke={color} strokeWidth="1.4" />
        </svg>
      );
    }

    case 'orbital': {
      const cx = 62 + rand() * 36;
      const cy = 38 + rand() * 24;
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          <circle cx={cx} cy={cy} r="40" fill="none" stroke={color} strokeOpacity="0.28" strokeWidth="1.5" strokeDasharray="5 4" />
          <circle cx={cx} cy={cy} r="25" fill="none" stroke={secondaryColor} strokeOpacity="0.5" strokeWidth="1.5" />
          <circle cx={cx} cy={cy} r="10" fill={color} fillOpacity="0.88" />
          <circle cx={cx + 25} cy={cy} r="4.5" fill={secondaryColor} />
          <circle cx={cx - 28} cy={cy - 28} r="4" fill="#F4F6F8" />
        </svg>
      );
    }

    case 'wave-mesh': {
      const amp = 12 + rand() * 18;
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          {[0, 1, 2, 3, 4].map((idx) => {
            const y = 24 + idx * 14;
            return (
              <path
                key={idx}
                d={`M0 ${y} Q 40 ${y - amp} 80 ${y} T 160 ${y}`}
                fill="none"
                stroke={idx % 2 === 0 ? color : secondaryColor}
                strokeOpacity={0.25 + idx * 0.14}
                strokeWidth="2"
              />
            );
          })}
        </svg>
      );
    }

    case 'bauhaus': {
      const rx = 14 + rand() * 34;
      const cx = 86 + rand() * 44;
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          <rect x={rx} y="16" width="44" height="68" rx="4" fill={color} fillOpacity="0.28" />
          <circle cx={cx} cy="48" r="26" fill={secondaryColor} fillOpacity="0.8" />
          <polygon points={`${cx - 32},84 ${cx + 8},40 ${cx + 26},84`} fill={color} />
        </svg>
      );
    }

    case 'radial-burst': {
      const cx = 30 + rand() * 100;
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          {[14, 28, 42, 56, 70].map((r, i) => (
            <circle key={r} cx={cx} cy="50" r={r} fill="none" stroke={i % 2 === 0 ? color : secondaryColor} strokeOpacity={0.55 - i * 0.08} strokeWidth="2" />
          ))}
        </svg>
      );
    }

    case 'data-matrix': {
      const cells = Array.from({ length: 48 }, () => ({
        alpha: 0.08 + rand() * 0.82,
        alt: rand() > 0.65,
      }));
      return (
        <svg viewBox="0 0 160 100" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="160" height="100" fill={bgColor} />
          {cells.map((c, idx) => {
            const col = idx % 8;
            const row = Math.floor(idx / 8);
            return (
              <rect
                key={idx}
                x={12 + col * 17.5}
                y={10 + row * 13.5}
                width="13"
                height="9.5"
                rx="2"
                fill={c.alt ? secondaryColor : color}
                fillOpacity={c.alpha}
              />
            );
          })}
        </svg>
      );
    }
  }
}
