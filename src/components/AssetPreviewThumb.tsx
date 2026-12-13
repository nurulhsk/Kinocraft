import { memo } from 'react';
import { AnimatedGraphicCanvas } from './AnimatedGraphicCanvas';
import { ArrowRight, Check, Type } from 'lucide-react';
import type { LibraryAsset } from '../types/studio';
import {
  GraphicShapeSvg,
  LucideIconRenderer,
  ProceduralSceneSvg,
} from './ProceduralVisuals';

function AssetPreviewThumbImpl({
  asset,
  compact = false,
}: {
  asset: LibraryAsset;
  compact?: boolean;
}) {
  const tpl = asset.elementTemplate;

  if (asset.thumbnailUrl) {
    return (
      <img
        src={asset.thumbnailUrl}
        alt={asset.name}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover rounded-md"
      />
    );
  }

  switch (asset.previewKind) {
    case 'vector-icon': {
      const style = tpl.badgeStyle || 'card';
      return (
        <div
          style={{
            backgroundColor:
              style === 'solid'
                ? tpl.color
                : style === 'minimal'
                ? 'transparent'
                : tpl.bgColor || '#1B1F29',
            borderColor:
              style === 'minimal' ? 'transparent' : `${tpl.color}66`,
          }}
          className="px-3 py-2 rounded-xl border flex flex-col items-center justify-center gap-1"
        >
          <LucideIconRenderer
            name={tpl.lucideIconName}
            color={style === 'solid' ? '#FFFFFF' : tpl.color}
            className={compact ? 'w-7 h-7' : 'w-10 h-10'}
          />
          {!compact && tpl.text && (
            <span
              className={`text-[10px] font-medium truncate max-w-[100px] ${
                style === 'solid' ? 'text-white' : 'text-[#CBD5E1]'
              }`}
            >
              {tpl.text}
            </span>
          )}
        </div>
      );
    }

    case 'graphic-shape':
      return (
        <div
          style={{
            backgroundColor: tpl.badgeStyle === 'card' ? tpl.bgColor || '#1B1F29' : 'transparent',
            borderColor: tpl.badgeStyle === 'card' ? `${tpl.color}55` : 'transparent',
          }}
          className={`flex items-center justify-center rounded-xl border ${
            compact ? 'w-16 h-12 p-1.5' : 'w-28 h-20 p-2.5'
          }`}
        >
          <GraphicShapeSvg
            kind={tpl.graphicShapeKind || 'arrow-right'}
            color={tpl.color}
            secondaryColor={tpl.secondaryColor || '#F4F6F8'}
          />
        </div>
      );

    case 'animated-graphic':
      return <AnimatedGraphicCanvas graphic={tpl} time={1.2} hoverPlay />;
    case 'pattern-visual':
      return (
        <div className="w-full h-full rounded-md overflow-hidden border border-white/10">
          <ProceduralSceneSvg
            kind={tpl.patternKind || 'constellation'}
            seed={tpl.visualSeed ?? 1}
            color={tpl.color}
            secondaryColor={tpl.secondaryColor || '#38BDF8'}
            bgColor={tpl.bgColor || '#141821'}
          />
        </div>
      );

    case 'heading':
      return (
        <div className="flex flex-col items-center gap-1 text-center px-2">
          <Type className="w-3.5 h-3.5 text-[#9AA3B2]" aria-hidden="true" />
          <span
            style={{ color: tpl.color }}
            className="text-xs font-display font-bold leading-tight line-clamp-2"
          >
            {tpl.text || 'Bold Title'}
          </span>
        </div>
      );

    case 'lower-third':
      return (
        <div className="w-full space-y-1 px-2">
          <p className="text-[10px] text-[#E2E8F0] line-clamp-2 leading-snug">
            {tpl.text || 'Explainer narration text'}
          </p>
          <div className="h-1 w-1/2 rounded bg-[#FF5722]/60" />
        </div>
      );

    case 'metric':
      return (
        <div className="text-center px-2">
          <span
            style={{ color: tpl.color }}
            className={`font-mono font-bold tabular-nums block ${compact ? 'text-base' : 'text-xl'}`}
          >
            {tpl.accentValue || '+148%'}
          </span>
          <span className="block text-[10px] text-[#9AA3B2] truncate max-w-[116px]">
            {tpl.text}
          </span>
        </div>
      );

    case 'stat-pair':
      return (
        <div className="w-full px-2 grid grid-cols-2 gap-1.5 text-center">
          <div className="rounded bg-[#1E232E] py-1 px-1">
            <span className="block font-mono text-[10px] text-[#9AA3B2] truncate">
              {tpl.subtext || 'Base'}
            </span>
          </div>
          <div
            style={{ backgroundColor: `${tpl.color}25`, borderColor: `${tpl.color}70` }}
            className="rounded border py-1 px-1"
          >
            <span
              style={{ color: tpl.color }}
              className="block font-mono text-[10px] font-bold truncate"
            >
              {tpl.accentValue || '+90%'}
            </span>
          </div>
        </div>
      );

    case 'step':
      return (
        <div
          style={{ backgroundColor: tpl.bgColor || '#1D222D' }}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 max-w-full"
        >
          <span
            style={{ backgroundColor: tpl.color }}
            className="px-1.5 py-0.5 rounded text-white font-mono text-[10px] font-bold shrink-0"
          >
            {tpl.accentValue || '01'}
          </span>
          <span className="text-[10px] text-[#F4F6F8] truncate">{tpl.text || 'Step item'}</span>
        </div>
      );

    case 'chart-bar': {
      const vals = tpl.chartValues ?? [34, 52, 74, 96];
      return (
        <div className="flex items-end gap-1.5 h-11 px-2">
          {vals.slice(0, 4).map((v, idx) => (
            <span
              key={idx}
              style={{
                height: `${Math.max(18, Math.min(100, v))}%`,
                backgroundColor: idx === vals.length - 1 ? tpl.color : '#4B5568',
              }}
              className="w-3 rounded-t"
            />
          ))}
        </div>
      );
    }

    case 'chart-donut': {
      const pct = tpl.chartValues?.[0] ?? 86;
      const r = 18;
      const circ = 2 * Math.PI * r;
      const offset = circ * (1 - pct / 100);
      return (
        <div className="relative flex items-center justify-center">
          <svg viewBox="0 0 48 48" className={compact ? 'w-12 h-12' : 'w-16 h-16'} aria-hidden="true">
            <circle cx="24" cy="24" r={r} fill="none" stroke="#2B3242" strokeWidth="5" />
            <circle
              cx="24"
              cy="24"
              r={r}
              fill="none"
              stroke={tpl.color}
              strokeWidth="5"
              strokeDasharray={circ}
              strokeDashoffset={offset}
              strokeLinecap="round"
              transform="rotate(-90 24 24)"
            />
          </svg>
          <span className="absolute font-mono text-[10px] font-bold text-[#F4F6F8] tabular-nums">
            {tpl.accentValue || `${pct}%`}
          </span>
        </div>
      );
    }

    case 'chart-line': {
      const vals = tpl.chartValues ?? [22, 38, 52, 74, 95];
      const pts = vals
        .map((v, idx) => {
          const x = 6 + (idx / Math.max(1, vals.length - 1)) * 88;
          const y = 38 - (Math.min(100, Math.max(5, v)) / 100) * 30;
          return `${x},${y}`;
        })
        .join(' ');
      return (
        <svg viewBox="0 0 100 44" className="w-full h-11 px-2" aria-hidden="true">
          <polyline
            points={pts}
            fill="none"
            stroke={tpl.color}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    }

    case 'chart-funnel': {
      const vals = tpl.chartValues ?? [100, 62, 28];
      const labels = tpl.chartLabels ?? ['Top', 'Mid', 'End'];
      return (
        <div className="w-full px-2.5 space-y-1">
          {vals.slice(0, 3).map((v, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <span className="text-[9px] text-[#9AA3B2] w-11 truncate">{labels[idx]}</span>
              <div className="flex-1 h-2 rounded bg-[#262D3C] overflow-hidden">
                <div
                  style={{
                    width: `${Math.max(15, Math.min(100, v))}%`,
                    backgroundColor: tpl.color,
                    opacity: 1 - idx * 0.22,
                  }}
                  className="h-full rounded"
                />
              </div>
            </div>
          ))}
        </div>
      );
    }

    case 'progress': {
      const pct = tpl.chartValues?.[0] ?? 78;
      return (
        <div className="w-full px-2.5 space-y-1.5">
          <div className="flex justify-between text-[10px]">
            <span className="text-[#CBD5E1] truncate">{tpl.text}</span>
            <span style={{ color: tpl.color }} className="font-mono font-bold tabular-nums">
              {pct}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-[#262D3C] overflow-hidden">
            <div
              style={{ width: `${pct}%`, backgroundColor: tpl.color }}
              className="h-full rounded-full"
            />
          </div>
        </div>
      );
    }

    case 'checklist':
      return (
        <div className="w-full px-2.5 space-y-1">
          {(tpl.listItems ?? ['Step one', 'Step two']).slice(0, 3).map((item, idx) => (
            <div key={idx} className="flex items-center gap-1.5 text-[10px] text-[#CBD5E1]">
              <Check className="w-3 h-3 shrink-0" style={{ color: tpl.color }} aria-hidden="true" />
              <span className="truncate">{item}</span>
            </div>
          ))}
        </div>
      );

    case 'process-flow': {
      const steps = tpl.listItems ?? ['Plan', 'Build', 'Ship'];
      return (
        <div className="w-full px-1.5 flex items-center justify-center gap-1">
          {steps.slice(0, 3).map((step, idx) => (
            <div key={idx} className="flex items-center gap-1 min-w-0">
              <span
                style={{
                  borderColor: `${tpl.color}70`,
                  backgroundColor: idx === 2 ? tpl.color : '#1E232E',
                  color: idx === 2 ? '#FFFFFF' : '#E2E8F0',
                }}
                className="px-1.5 py-1 rounded border text-[9px] font-medium truncate max-w-[54px]"
              >
                {step}
              </span>
              {idx < 2 && <ArrowRight className="w-2.5 h-2.5 text-[#6B7486] shrink-0" aria-hidden="true" />}
            </div>
          ))}
        </div>
      );
    }

    case 'comparison':
      return (
        <div className="w-full px-2 grid grid-cols-2 gap-1.5 text-[10px]">
          <div className="rounded bg-[#1E232E] p-1.5 text-[#9AA3B2] truncate text-center">
            {tpl.subtext || 'Before'}
          </div>
          <div
            style={{ backgroundColor: tpl.color }}
            className="rounded p-1.5 text-white font-semibold truncate text-center"
          >
            {tpl.accentValue || 'After'}
          </div>
        </div>
      );

    case 'device':
      return (
        <div className="flex items-center gap-2 px-2">
          <div
            style={{ borderColor: `${tpl.color}88` }}
            className="w-8 h-12 rounded-lg bg-[#0F1115] border-2 flex items-center justify-center shrink-0"
          >
            <LucideIconRenderer name={tpl.lucideIconName} color={tpl.color} className="w-4 h-4" />
          </div>
          {!compact && (
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold text-[#F4F6F8] truncate">
                {tpl.text}
              </span>
              <span className="block text-[9px] text-[#9AA3B2] truncate">{tpl.subtext}</span>
            </div>
          )}
        </div>
      );

    case 'browser-card':
      return (
        <div className="w-full rounded-lg border border-white/12 bg-[#161A23] overflow-hidden">
          <div className="px-2 py-1 bg-[#1E2431] flex items-center gap-1 border-b border-white/8">
            <span className="w-1.5 h-1.5 rounded-full bg-[#EF4444]/80" />
            <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B]/80" />
            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]/80" />
            <span className="text-[8px] font-mono text-[#9AA3B2] truncate ml-1">
              {tpl.accentValue || 'app.studio.io'}
            </span>
          </div>
          <div className="p-2 flex items-center gap-2">
            <LucideIconRenderer name={tpl.lucideIconName} color={tpl.color} className="w-4 h-4 shrink-0" />
            <span className="text-[10px] font-medium text-[#F4F6F8] truncate">{tpl.text}</span>
          </div>
        </div>
      );

    case 'chat-bubble':
      return (
        <div
          style={{ backgroundColor: tpl.bgColor || '#1B1F29', borderColor: `${tpl.color}55` }}
          className="w-full rounded-xl border p-2 space-y-1"
        >
          <span style={{ color: tpl.color }} className="block text-[9px] font-mono font-bold truncate">
            {tpl.accentValue || '5.0 ★'}
          </span>
          <p className="text-[10px] text-[#F4F6F8] line-clamp-2 leading-tight">{tpl.text}</p>
        </div>
      );

    case 'ui-toast':
      return (
        <div
          style={{ backgroundColor: tpl.bgColor || '#1B1F29', borderColor: `${tpl.color}66` }}
          className="w-full rounded-lg border px-2 py-1.5 flex items-center gap-2"
        >
          <LucideIconRenderer name={tpl.lucideIconName} color={tpl.color} className="w-4 h-4 shrink-0" />
          <div className="min-w-0">
            <span className="block text-[10px] font-semibold text-[#F4F6F8] truncate">
              {tpl.text}
            </span>
            <span className="block text-[9px] text-[#9AA3B2] truncate">{tpl.subtext}</span>
          </div>
        </div>
      );

    case 'arrow':
      return (
        <GraphicShapeSvg kind="arrow-right" color={tpl.color} className="w-12 h-5" />
      );

    case 'callout':
    default:
      return (
        <div
          style={{ backgroundColor: tpl.bgColor || '#1E232E' }}
          className="w-full rounded-lg border border-white/12 p-2 flex items-center gap-2"
        >
          {tpl.lucideIconName && (
            <LucideIconRenderer name={tpl.lucideIconName} color={tpl.color} className="w-4 h-4 shrink-0" />
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <span
              style={{ color: tpl.color }}
              className="block text-[10px] font-semibold truncate"
            >
              {tpl.text || 'Callout'}
            </span>
            <div className="h-1.5 w-3/4 rounded bg-white/25" />
          </div>
        </div>
      );
  }
}

export const AssetPreviewThumb = memo(AssetPreviewThumbImpl);
