import React, { useMemo, useLayoutEffect, useRef } from 'react';
import { drawLyricMotion } from '../utils/lyricMotion';
import { captionAdvancedStyle } from '../utils/captionStudioControls';
import { captionWordColor, captionWordPose, pillColorWithAlpha } from '../utils/captionWordPose';
import type { CaptionShadowStyle, CaptionStyleConfig } from '../types/studio';
import {
  captionBalancedMaxWidthCh,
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
  /** Real word onsets relative to the caption window, when known. */
  wordTimes?: readonly { text: string; startSec: number; endSec: number }[];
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
  emphasis: number,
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
    case 'neon': {
      const glow = Math.max(0, Math.min(1, emphasis));
      return glow > 0.001
        ? `0 0 ${Math.round(10 * s)}px ${pillColorWithAlpha(activeColor, glow)}, 0 0 ${Math.round(22 * s)}px ${pillColorWithAlpha(activeColor, glow)}`
        : `0 ${Math.round(2 * s)}px ${Math.round(8 * s)}px rgba(0,0,0,0.75)`;
    }
  }
}

/**
 * One caption word. Memoized on primitive props: during playback
 * only the active word's pose changes, so the rest of the line
 * must not re-render (and repaint its text shadow) at 60fps.
 */
const CaptionWord = React.memo(function CaptionWord(props: {
  displayText: string;
  isActive: boolean;
  hasEmphasis: boolean;
  visible: boolean;
  lift: number;
  poseScale: number;
  opacity: number;
  emphasis: number;
  pillAlpha: number;
  scale: number;
  strokePx: number;
  styleConfig: CaptionStyleConfig;
}) {
  const { displayText, isActive, hasEmphasis, visible, lift, poseScale, opacity, emphasis, pillAlpha, scale, strokePx, styleConfig } = props;
  const baseColor = hasEmphasis ? styleConfig.keywordColor : styleConfig.textColor;
  // Same emphasis-driven blend export uses; no CSS colour transition,
  // which would lag preview behind the exported frames.
  const resolvedColor = captionWordColor(baseColor, styleConfig.activeWordColor, emphasis);
  const pillSpace = Boolean(styleConfig.activePillColor && styleConfig.activePillColor !== 'transparent');
  const showPill = pillSpace && pillAlpha > 0.001;
  // Pill padding is reserved on every word whenever a pill colour is set,
  // cancelled in full by negative margin: the pill then only fades
  // (pillAlpha, the same emphasis curve export uses), neighbouring words
  // never shift when the active word changes, and word spacing stays the
  // natural flex gap — export lays words out at natural width and draws
  // the pill around the text, so preview must match. Cancelling only
  // half the padding stretched every gap by ~half a pill pad per word
  // (visible in the default project caption, 2026-12-24).
  const pillPadX = pillSpace ? Math.max(3, Math.round(5 * scale)) : 0;
  return (
    <span
      data-active-word={isActive ? 'true' : undefined}
      data-keyword={hasEmphasis ? 'true' : undefined}
      style={{
        color: resolvedColor,
        backgroundColor: showPill ? pillColorWithAlpha(styleConfig.activePillColor, pillAlpha) : 'transparent',
        padding: pillSpace ? `${Math.max(1, Math.round(2 * scale))}px ${pillPadX}px` : undefined,
        margin: pillSpace ? `0 -${pillPadX}px` : undefined,
        visibility: visible ? 'visible' : 'hidden',
        maxWidth: '100%',
        minWidth: 0,
        overflowWrap: 'normal', wordBreak: 'keep-all', whiteSpace: 'nowrap',
        borderRadius: pillSpace ? `${Math.max(4, Math.round(7 * scale))}px` : undefined,
        transform: `translate3d(0,${lift * scale}px,0) scale(${poseScale})`,
        opacity,
        textShadow: buildTextShadow(styleConfig.shadowStyle, styleConfig.activeWordColor, emphasis, scale),
        WebkitTextStroke: strokePx > 0 ? `${strokePx}px ${styleConfig.strokeColor}` : undefined,
        paintOrder: strokePx > 0 ? 'stroke fill' : undefined,
      }}
      className="inline-block"
    >
      {displayText}
    </span>
  );
});

export function CaptionRenderer({
  caption,
  sceneId,
  sceneDuration,
  localTime,
  styleConfig,
  manualHighlights,
  wordTimes,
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
        manualHighlights,
        wordTimes
      ),
    [caption, sceneDuration, localTime, styleConfig, manualHighlights, wordTimes]
  );

  const lyricCanvas = useRef<HTMLCanvasElement>(null);
  // Paint through a ref so the resize observer lives for the
  // component's life. Recreating it (and forcing layout with
  // getBoundingClientRect) on every animation frame was the
  // same churn already removed from the type/particle canvases;
  // size comes from the observer entry / clientWidth instead.
  const lyricPaintRef = useRef<() => void>(() => {});
  lyricPaintRef.current = () => {
    const canvas=lyricCanvas.current; if(!canvas || !styleConfig.lyricMotion)return;
    const cw=canvas.clientWidth, ch=canvas.clientHeight;
    if(!cw||!ch)return;
    const dpr=Math.min(2,window.devicePixelRatio||1);
    const w=Math.round(cw*dpr),h=Math.round(ch*dpr);
    if(canvas.width!==w)canvas.width=w;
    if(canvas.height!==h)canvas.height=h;
    const ctx=canvas.getContext('2d');
    if(ctx){ctx.clearRect(0,0,w,h);drawLyricMotion(ctx,caption,sceneDuration,localTime,w,h,styleConfig,manualHighlights,sceneId);}
  };
  useLayoutEffect(() => {
    const canvas=lyricCanvas.current; if(!canvas)return;
    const observer=new ResizeObserver(()=>lyricPaintRef.current());
    observer.observe(canvas);
    return()=>observer.disconnect();
  },[]);
  useLayoutEffect(() => { lyricPaintRef.current(); });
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
          // Balanced two-line wrap: the visible chunk narrows to
          // hug two even lines instead of stretching the pill
          // frame-wide. Measured on the chunk on screen, not the
          // whole caption — a 4-word chunk of a long line must not
          // inherit the full line's width.
          maxWidth: (() => {
            const cap = `${Math.max(48, Math.min(96, styleConfig.maxWidthPct))}%`;
            const ch = captionBalancedMaxWidthCh(frame.visibleWords.map(w => w.displayText).join(' '));
            return ch ? `min(${cap}, ${ch}ch)` : cap;
          })(),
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
          const pose=captionWordPose(styleConfig.wordAnimation,word.index,frame.activeWordIndex,{localTimeSec:localTime,startSec:word.startSec,endSec:word.endSec});
          return (
            <CaptionWord
              key={`${word.index}-${word.rawText}`}
              displayText={word.displayText}
              isActive={pose.active}
              hasEmphasis={word.isManuallyHighlighted||word.isKeyword}
              visible={pose.visible}
              lift={pose.lift}
              poseScale={pose.scale}
              opacity={pose.opacity}
              emphasis={pose.emphasis}
              pillAlpha={pose.pillAlpha}
              scale={scale}
              strokePx={strokePx}
              styleConfig={styleConfig}
            />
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
