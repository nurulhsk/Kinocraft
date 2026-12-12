import React, { useMemo, useLayoutEffect, useRef } from 'react';
import { drawLyricMotion } from '../utils/lyricMotion';
import { captionAdvancedStyle } from '../utils/captionStudioControls';
import type { CaptionShadowStyle, CaptionStyleConfig } from '../types/studio';
import {
  computeCaptionFrameAtTime,
  getCaptionFontCss,
} from '../utils/captionEngine';

interface CaptionRendererProps {
  caption: string;
  sceneId?: string;
  sceneDuration: number;
  localTime: number;
  styleConfig: CaptionStyleConfig;
  manualHighlights?: number[];
  stageWidthPx: number;
  isPlaying?: boolean;
  className?: string;
}

function hexToRgba(hex: string, alpha: number): string {
  const safeAlpha = Math.max(0, Math.min(1, alpha));
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`;
  }
  return hex;
}

function buildTextShadow(
  shadowStyle: CaptionShadowStyle,
  activeColor: string,
  isActive: boolean,
  scale: number
): string | undefined {
  const s = Math.max(0.5, scale);
  switch (shadowStyle) {
    case 'none':
      return undefined;
    case 'soft':
      return `0 ${Math.round(2 * s)}px ${Math.round(8 * s)}px rgba(0,0,0,0.72)`;
    case 'deep-3d':
      return `0 ${Math.round(3 * s)}px 0 rgba(0,0,0,0.86), 0 ${Math.round(6 * s)}px ${Math.round(14 * s)}px rgba(0,0,0,0.72)`;
    case 'neon':
      return isActive
        ? `0 0 ${Math.round(10 * s)}px ${activeColor}, 0 0 ${Math.round(22 * s)}px ${activeColor}`
        : `0 ${Math.round(2 * s)}px ${Math.round(8 * s)}px rgba(0,0,0,0.75)`;
  }
}

export function CaptionRenderer({
  caption,
  sceneId,
  sceneDuration,
  localTime,
  styleConfig,
  manualHighlights,
  stageWidthPx,
  isPlaying = false,
  className = '',
}: CaptionRendererProps) {
  const advanced = captionAdvancedStyle(styleConfig);
  const frame = useMemo(
    () =>
      computeCaptionFrameAtTime(
        caption,
        sceneDuration,
        localTime,
        styleConfig,
        manualHighlights
      ),
    [caption, sceneDuration, localTime, styleConfig, manualHighlights]
  );

  const lyricCanvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas=lyricCanvas.current; if(!canvas || !styleConfig.lyricMotion)return;
    const paint=()=>{const r=canvas.getBoundingClientRect(); if(!r.width||!r.height)return; const dpr=Math.min(2,window.devicePixelRatio||1); const w=Math.round(r.width*dpr),h=Math.round(r.height*dpr); if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h; const ctx=canvas.getContext('2d'); if(ctx){ctx.clearRect(0,0,w,h);drawLyricMotion(ctx,caption,sceneDuration,localTime,w,h,styleConfig,manualHighlights,sceneId);}};
    paint(); const observer=new ResizeObserver(paint);observer.observe(canvas);return()=>observer.disconnect();
  },[caption,sceneDuration,localTime,styleConfig,manualHighlights,sceneId]);
  if(styleConfig.lyricMotion)return <canvas ref={lyricCanvas} className={`absolute inset-0 w-full h-full pointer-events-none z-30 ${className}`} aria-label="Animated lyric overlay" />;
  if (frame.visibleWords.length === 0) return null;

  // Responsive scale relative to a 640px desktop stage reference
  const scale = Math.max(0.42, Math.min(1.35, stageWidthPx / 640));
  const computedFontPx = Math.max(10, Math.round(styleConfig.fontSize * 0.68 * scale));
  const strokePx =
    styleConfig.strokeWidthPx > 0
      ? Math.max(0.6, Number((styleConfig.strokeWidthPx * 0.65 * scale).toFixed(2)))
      : 0;

  const justifyClass =
    styleConfig.align === 'left'
      ? 'justify-start text-left'
      : styleConfig.align === 'right'
        ? 'justify-end text-right'
        : 'justify-center text-center';

  const containerBg =
    styleConfig.bgOpacity > 0.01
      ? hexToRgba(styleConfig.bgColor, styleConfig.bgOpacity)
      : 'transparent';

  const padX = styleConfig.bgOpacity > 0.01 ? Math.max(8, Math.round(14 * scale)) : Math.round(6 * scale);
  const padY = styleConfig.bgOpacity > 0.01 ? Math.max(5, Math.round(8 * scale)) : Math.round(4 * scale);

  return (
    <div
      data-testid="stage-caption-overlay"
      data-caption-template={styleConfig.templateId}
      data-caption-animation={styleConfig.wordAnimation}
      style={{
        top: `${Math.max(6, Math.min(92, styleConfig.verticalOffsetPct))}%`,
        transform: `translate(${advanced.xOffsetPct}%, -50%) scaleY(${advanced.heightScale})`,
        opacity: advanced.opacity,
      }}
      className={`absolute inset-x-0 px-3 flex ${justifyClass} pointer-events-none z-30 ${className}`}
    >
      <div
        style={{
          maxWidth: `${Math.max(48, Math.min(96, styleConfig.maxWidthPct))}%`,
          backgroundColor: containerBg,
          backdropFilter:
            styleConfig.bgOpacity > 0.01 && styleConfig.bgBlurPx > 0
              ? `blur(${Math.round(styleConfig.bgBlurPx * scale)}px)`
              : undefined,
          WebkitBackdropFilter:
            styleConfig.bgOpacity > 0.01 && styleConfig.bgBlurPx > 0
              ? `blur(${Math.round(styleConfig.bgBlurPx * scale)}px)`
              : undefined,
          borderRadius: `${Math.round(styleConfig.borderRadiusPx * scale)}px`,
          padding: `${padY}px ${padX}px`,
          border:
            styleConfig.bgOpacity > 0.05 ? '1px solid rgba(255,255,255,0.10)' : undefined,
          fontFamily: getCaptionFontCss(styleConfig.fontFamily),
          fontSize: `${computedFontPx}px`,
          fontWeight: styleConfig.fontWeight,
          letterSpacing: `${styleConfig.letterSpacing}em`,
          lineHeight: styleConfig.lineHeight,
        }}
        className={`inline-flex flex-wrap items-center gap-x-[0.38em] gap-y-[0.18em] transition-[background-color,border-radius] duration-150 ${justifyClass}`}
      >
        {styleConfig.showSpeakingDot && (
          <span
            aria-hidden="true"
            className={`inline-block rounded-full shrink-0 mr-1 ${isPlaying ? 'animate-pulse' : ''}`}
            style={{
              width: `${Math.max(6, Math.round(8 * scale))}px`,
              height: `${Math.max(6, Math.round(8 * scale))}px`,
              backgroundColor: styleConfig.activeWordColor,
            }}
          />
        )}

        {frame.visibleWords.map((word) => {
          const isActive = word.index === frame.activeWordIndex;
          const isSpoken = word.index < frame.activeWordIndex;
          const isFuture = word.index > frame.activeWordIndex;

          // Progressive reveal hides future words in typewriter mode
          if (styleConfig.wordAnimation === 'type-reveal' && isFuture) {
            return null;
          }

          const hasEmphasis = word.isManuallyHighlighted || word.isKeyword;
          const resolvedColor = isActive
            ? styleConfig.activeWordColor
            : hasEmphasis
              ? styleConfig.keywordColor
              : styleConfig.textColor;

          const showPill =
            isActive &&
            styleConfig.activePillColor &&
            styleConfig.activePillColor !== 'transparent';

          let wordTransform = 'translate3d(0, 0, 0) scale(1)';
          let wordOpacity = 1;
          let activeScalePad = false;

          switch (styleConfig.wordAnimation) {
            case 'pop-scale':
              wordTransform = isActive ? 'scale(1.1)' : 'scale(1)';
              wordOpacity = isFuture ? 0.78 : 1;
              activeScalePad = isActive;
              break;
            case 'karaoke-pill':
              wordTransform = isActive ? 'scale(1.03)' : 'scale(1)';
              wordOpacity = isFuture ? 0.82 : 1;
              break;
            case 'bounce-lift':
              wordTransform = isActive
                ? `translate3d(0, -${Math.max(2, Math.round(4 * scale))}px, 0) scale(1.06)`
                : 'translate3d(0, 0, 0) scale(1)';
              wordOpacity = isFuture ? 0.76 : 1;
              activeScalePad = isActive;
              break;
            case 'glow-pulse':
              wordTransform = isActive ? 'scale(1.05)' : 'scale(1)';
              wordOpacity = isFuture ? 0.72 : 1;
              activeScalePad = isActive;
              break;
            case 'type-reveal':
              wordOpacity = isSpoken || isActive ? 1 : 0;
              break;
            case 'fade-smooth':
              wordOpacity = isActive ? 1 : isSpoken ? 0.94 : 0.65;
              break;
          }

          const wordShadow = buildTextShadow(
            styleConfig.shadowStyle,
            styleConfig.activeWordColor,
            isActive,
            scale
          );

          return (
            <span
              key={`${word.index}-${word.rawText}`}
              data-active-word={isActive ? 'true' : undefined}
              data-keyword={hasEmphasis ? 'true' : undefined}
              style={{
                color: resolvedColor,
                backgroundColor: showPill ? styleConfig.activePillColor : 'transparent',
                padding: showPill
                  ? `${Math.max(1, Math.round(2 * scale))}px ${Math.max(4, Math.round(7 * scale))}px`
                  : activeScalePad
                    ? `0 ${Math.max(2, Math.round(4 * scale))}px`
                    : undefined,
                borderRadius: showPill ? `${Math.max(4, Math.round(7 * scale))}px` : undefined,
                transform: wordTransform,
                opacity: wordOpacity,
                textShadow: wordShadow,
                WebkitTextStroke:
                  strokePx > 0 ? `${strokePx}px ${styleConfig.strokeColor}` : undefined,
                paintOrder: strokePx > 0 ? 'stroke fill' : undefined,
              }}
              className="inline-block transition-[transform,opacity,color,background-color] duration-150 ease-out will-change-transform"
            >
              {word.displayText}
            </span>
          );
        })}

        {styleConfig.wordAnimation === 'type-reveal' && (
          <span
            aria-hidden="true"
            style={{
              width: `${Math.max(2, Math.round(2.5 * scale))}px`,
              height: `${Math.round(computedFontPx * 0.95)}px`,
              backgroundColor: styleConfig.activeWordColor,
            }}
            className="inline-block ml-0.5 align-middle opacity-90"
          />
        )}
      </div>
    </div>
  );
}
