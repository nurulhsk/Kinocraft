import { documentaryCoverGeometry, documentarySourceTime, documentaryRevealFraction } from './documentaryMedia';
import { measureCached, wrapLines, clearExportTextCaches } from './exportTextCache';
import { ExportRasterBudget, BACKGROUND_RASTER_PIXEL_BUDGET, exportPrewarmCount } from './exportRasterBudget';
import { drawDiagramImage } from './diagramImagePlacement';
import {drawGraded,effectiveGrade} from './chromaCraft';
import {drawParticles,normalizeParticles} from './particleForge';
import { applyDepthMotion, layerDepthFactor } from './depthMotion';
import { applyLinkedTransforms } from './layerLink';
import { drawVector } from './vectorDocument';
import { drawTypeMotion, normalizeTypeMotion } from './typeMotion';
import { applyLayerTextCase, metricFontAtScale, layerCanvasFont, requireLayerFonts, resolvedLayerLineHeight, setCanvasLetterSpacing } from './layerFonts';
import { requireCaptionFont } from './captionFonts';
import { drawLyricMotion } from './lyricMotion';
import { captionAdvancedStyle } from './captionStudioControls';
import { captionWordColor, captionWordPose, pillColorWithAlpha } from './captionWordPose';
import { motionPose } from './motionComposer';
import { applyCamera, cameraAtTime } from './cameraMotion';
import {routeRevealDocument} from './routeReveal';
import { clipVisible, clipWindow } from './layerClips';
import { clipMotionClock, incomingBridgeMotionTime, outgoingBridgeMotionTime } from './bridgeMotionClock';
import { drawAnimatedGraphic } from './animatedGraphics';
import { drawTopicIcon } from './topicIcon';
import { sceneDurationSec, sceneCaptionTiming } from './subtitles';
import { prepareExportAudio } from './exportAudio';
import { boundedLoad } from './boundedLoad';
import type {
  AspectRatio,
  CanvasElement,
  CaptionStyleConfig,
  Scene,
  VideoProject,
} from '../types/studio';
import {
  captionAtSceneTime,
  captionWordTimesForScene,
  type CaptionCueWordTimes,
  matchingCaptionRows,
  computeCaptionFrameAtTime,
  createDefaultCaptionStyle,
  getCaptionFontCss,
} from './captionEngine';
import {
  computeElementAnimationState,
  getCanvasDimensions,
  getSceneAtTime,
  getTotalDuration,
} from './timeline';
import { computeBridgeTransitionFrames, getTransitionDuration, normalizeTransitionType } from './transitions';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

// Scene identity is stable across preview/export frames (immutable project
// state), so per-scene derivations are cached instead of rebuilt per frame.
const captionRowsCache = new WeakMap<Scene, ReturnType<typeof matchingCaptionRows>>();
function cachedCaptionRows(scene: Scene) {
  if (!captionRowsCache.has(scene)) captionRowsCache.set(scene, matchingCaptionRows(scene));
  return captionRowsCache.get(scene);
}
const cutSceneCache = new WeakMap<Scene, Scene>();
function cutScene(scene: Scene): Scene {
  let cut = cutSceneCache.get(scene);
  if (!cut) { cut = { ...scene, transition: 'cut' }; cutSceneCache.set(scene, cut); }
  return cut;
}
const sortedCache = new WeakMap<readonly CanvasElement[], CanvasElement[]>();
function sortedElements(elements: readonly CanvasElement[]): CanvasElement[] {
  let sorted = sortedCache.get(elements);
  if (!sorted) {
    sorted = elements.every((el, i, arr) => i === 0 || arr[i - 1].zIndex <= el.zIndex)
      ? [...elements]
      : [...elements].sort((a, b) => a.zIndex - b.zIndex);
    sortedCache.set(elements, sorted);
  }
  return sorted;
}
const gradientStopsCache = new Map<string, { angle: number; from?: string; to?: string }>();
function gradientStops(css: string | undefined) {
  const key = css ?? '';
  let parsed = gradientStopsCache.get(key);
  if (!parsed) {
    const match = css?.match(/^linear-gradient\(\s*([\d.]+)deg\s*,\s*(#[\da-f]{3,8})\s+0%\s*,\s*(#[\da-f]{3,8})\s+100%\s*\)$/i);
    parsed = { angle: Number(match?.[1] ?? 135), from: match?.[2], to: match?.[3] };
    if (gradientStopsCache.size >= 256) gradientStopsCache.clear();
    gradientStopsCache.set(key, parsed);
  }
  return parsed;
}

export function collectRenderImageUrls(scenes: readonly Scene[]): string[] {
  const urls = new Set<string>();
  for (const scene of scenes) {
    if (scene.backgroundType === 'image' && scene.backgroundImage) urls.add(scene.backgroundImage);
    for (const el of scene.elements) {
      const window = clipWindow(el, sceneDurationSec(scene));
      if (!el.hidden && window.end > window.start && el.type === 'image' && el.imageUrl && el.mediaKind!=='video') urls.add(el.imageUrl);
    }
  }

  return Array.from(urls);
}

export async function loadRenderImages(urls: readonly string[], signal?: AbortSignal, existing?: ReadonlyMap<string, HTMLImageElement>): Promise<Map<string, HTMLImageElement>> {
  const map = new Map<string, HTMLImageElement>();
  await boundedLoad([...new Set(urls)], 4, async (url, activeSignal) => {
    const cached = existing?.get(url);
    if (cached) { map.set(url, cached); return; }
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const cleanup=()=>{activeSignal.removeEventListener('abort',abort);img.onload=null;img.onerror=null;clearTimeout(timeout);};
      const fail=(error:unknown)=>{cleanup();img.removeAttribute('src');reject(error);};
      const abort=()=>fail(activeSignal.reason ?? new DOMException('Aborted','AbortError'));
      const timeout=setTimeout(()=>fail(new Error('Required render image timed out after 30 seconds')),30000);
      img.onload=()=>{cleanup();resolve(img);};
      img.onerror=()=>fail(new Error(`Unable to load required image for rendering: ${url.slice(0,160)}`));
      activeSignal.addEventListener('abort',abort,{once:true});
      if(activeSignal.aborted)abort();else img.src=url;
    });
    activeSignal.throwIfAborted();
    map.set(url,image);
  },signal);
  return map;
}

export async function preloadImages(project: VideoProject, signal?: AbortSignal): Promise<Map<string, HTMLImageElement>> {
  return loadRenderImages(collectRenderImageUrls(project.scenes), signal);
}

/*
 * Background raster cache: a scene background (solid/gradient/image+scrim)
 * never depends on time, yet it was repainted — gradient rebuilt, full-frame
 * image resampled — on every one of the 60 frames a second. Rasterize once
 * per scene+size and blit; the blit happens under the same camera transform
 * and before the same transition setup as the direct paint, so output is
 * unchanged. Scene identity is the owner (immutable project state).
 */
const backgroundRasters = new ExportRasterBudget<Scene, HTMLCanvasElement>(BACKGROUND_RASTER_PIXEL_BUDGET);
function backgroundRaster(scene: Scene, width: number, height: number, imageCache: Map<string, HTMLImageElement>): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || scene.backgroundType === 'solid') return null;
  const img = scene.backgroundType === 'image' && scene.backgroundImage ? imageCache.get(scene.backgroundImage) : undefined;
  if (scene.backgroundType === 'image' && scene.backgroundImage && !img) return null;
  const key = `${width}x${height}|${scene.backgroundType}|${scene.backgroundColor}|${scene.backgroundGradient ?? ''}|${img ? objectToken(img) : 0}`;
  const hit = backgroundRasters.get(scene, key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const bctx = canvas.getContext('2d');
  if (!bctx) return null;
  bctx.fillStyle = scene.backgroundColor || '#14171F';
  bctx.fillRect(0, 0, width, height);
  if (scene.backgroundType === 'gradient') {
    const stops = gradientStops(scene.backgroundGradient);
    const angle = (stops.angle * Math.PI) / 180;
    const dx = Math.sin(angle), dy = -Math.cos(angle);
    const length = Math.abs(width * dx) + Math.abs(height * dy);
    const grad = bctx.createLinearGradient(width / 2 - dx * length / 2, height / 2 - dy * length / 2, width / 2 + dx * length / 2, height / 2 + dy * length / 2);
    grad.addColorStop(0, stops.from ?? scene.backgroundColor ?? '#12151C');
    grad.addColorStop(1, stops.to ?? '#222938');
    bctx.fillStyle = grad;
    bctx.fillRect(0, 0, width, height);
  } else if (img) {
    const imgRatio = img.width / img.height;
    const canvasRatio = width / height;
    let drawW = width;
    let drawH = height;
    let offsetX = 0;
    let offsetY = 0;
    if (imgRatio > canvasRatio) {
      drawW = height * imgRatio;
      offsetX = (width - drawW) / 2;
    } else {
      drawH = width / imgRatio;
      offsetY = (height - drawH) / 2;
    }
    bctx.drawImage(img, offsetX, offsetY, drawW, drawH);
    const scrim = bctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, 'rgba(15,17,21,0.45)');
    scrim.addColorStop(0.5, 'rgba(15,17,21,0.2)');
    scrim.addColorStop(1, 'rgba(15,17,21,0.75)');
    bctx.fillStyle = scrim;
    bctx.fillRect(0, 0, width, height);
  }
  backgroundRasters.set(scene, key, canvas, canvas.width * canvas.height);
  return canvas;
}

/**
 * Caption overlay for one scene at a local time. Captions are an
 * overlay, not scene content: callers draw this once, untransformed,
 * after the scene/bridge composite — the same fixed pose the preview
 * CaptionRenderer uses. Baking the caption into each bridge layer
 * slid it 85% off-frame mid-slide, blurred it 10px mid-blur-dissolve,
 * clipped it mid-wipe, dipped it to invisible mid-dip-black, and
 * ghosted the outgoing caption under the incoming one in export
 * while the preview showed one fixed caption.
 */
function drawSceneCaptionOverlay(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  localTime: number,
  width: number,
  height: number,
  captionStyle?: CaptionStyleConfig,
  // Voiceover subtitle cues + this scene's absolute start, so
  // export karaoke follows real Whisper/SRT onsets exactly as
  // the preview does instead of estimated timing.
  voiceCues?: readonly CaptionCueWordTimes[],
  sceneStartSec = 0,
): void {
  const unit = Math.min(width, height) / 1080;
  const showCaptions = true;
  // 3. Kinetic Voiceover Captions overlay
  const captionTiming = sceneCaptionTiming(scene);
  // Main's timed caption rows take precedence when they still match the caption text;
  // otherwise the branch captionWindow path is used unchanged.
  const captionRowsMatch = Boolean(cachedCaptionRows(scene));
  const rowCaption = captionRowsMatch ? captionAtSceneTime(scene, localTime) : undefined;
  const activeCaption = rowCaption
    ? { text: rowCaption.text, duration: rowCaption.duration, time: rowCaption.time, highlights: rowCaption.highlights }
    : { text: scene.caption, duration: captionTiming.duration, time: localTime - captionTiming.start, highlights: scene.captionHighlightedWords };
  if (showCaptions && (captionRowsMatch ? Boolean(rowCaption?.text.trim()) : Boolean(scene.caption.trim()) && (!scene.captionWindow || (localTime >= captionTiming.start && localTime < captionTiming.end)))) {
    const capStyle = captionStyle ?? createDefaultCaptionStyle('karaoke-pill');
    if (capStyle.lyricMotion) {
      const lyricStyle = scene.lyricMotion
        ? { ...capStyle, lyricMotion: { ...capStyle.lyricMotion, ...scene.lyricMotion } } : capStyle;
      drawLyricMotion(ctx, activeCaption.text, activeCaption.duration, activeCaption.time, width, height, lyricStyle, activeCaption.highlights, scene.id);
    } else {
    const frame = computeCaptionFrameAtTime(
      activeCaption.text,
      activeCaption.duration,
      activeCaption.time,
      capStyle,
      activeCaption.highlights,
      rowCaption
        ? rowCaption.wordTimes ?? captionWordTimesForScene(
            voiceCues, rowCaption.text, sceneStartSec + rowCaption.startSec, rowCaption.duration, 0)
        : captionWordTimesForScene(
            voiceCues, scene.caption, sceneStartSec, scene.duration, captionTiming.start),
    );
    // Reserve future word positions even for progressive reveal.
    const wordsToRender = frame.visibleWords;

    if (wordsToRender.length > 0) {
      const capFontSize = Math.round(capStyle.fontSize * 1.15 * unit);
      const fontFamilyCss = getCaptionFontCss(capStyle.fontFamily);
      ctx.font = `${capStyle.fontWeight} ${capFontSize}px ${fontFamilyCss}`;
      const spaceW = measureCached(ctx, ' '); // natural word spacing, never stretched
      const padX = capStyle.bgOpacity > 0.01 ? 26 * unit : 12 * unit;
      const pillSpace=Boolean(capStyle.activePillColor&&capStyle.activePillColor!=='transparent');
      const wordPad=0; const pillPad=(pillSpace?8:0)*unit; // pill drawn around text, layout width stays natural
      const maxW = Math.max(1,Math.min(width*.94,width*(Math.max(48,Math.min(96,capStyle.maxWidthPct))/100))-padX*2);
      const wordWidth=(word:typeof wordsToRender[number])=>Math.min(maxW,measureCached(ctx,word.displayText)+wordPad*2);

      // Wrap timed words into measured lines
      const lines: Array<{ words: typeof wordsToRender; width: number }> = [];
      let curWords: typeof wordsToRender = [];
      let curW = 0;
      for (const word of wordsToRender) {
        const wWidth = wordWidth(word);
        const added = curWords.length > 0 ? spaceW + wWidth : wWidth;
        if (curW + added > maxW && curWords.length > 0) {
          lines.push({ words: curWords, width: curW });
          curWords = [word];
          curW = wWidth;
        } else {
          curWords.push(word);
          curW += added;
        }
      }
      if (curWords.length > 0) {
        lines.push({ words: curWords, width: curW });
      }
      // Balanced two-line wrap (preview parity): greedy fill made
      // one frame-wide line plus a short orphan and the pill
      // stretched over the subject. Re-break at the split whose
      // widest line is narrowest; the pill then hugs both lines.
      if (lines.length === 2) {
        const widths = wordsToRender.map(wordWidth);
        const totalW = widths.reduce((a, b) => a + b, 0) + spaceW * (widths.length - 1);
        let bestSplit = -1, bestWidest = Math.max(lines[0].width, lines[1].width), leftW = 0;
        for (let i = 0; i < widths.length - 1; i++) {
          leftW += widths[i] + (i > 0 ? spaceW : 0);
          const widest = Math.max(leftW, totalW - leftW - spaceW);
          if (widest < bestWidest) { bestWidest = widest; bestSplit = i + 1; }
        }
        if (bestSplit > 0) {
          const mk = (ws: typeof wordsToRender) => ({
            words: ws,
            width: ws.reduce((a, w) => a + wordWidth(w), 0) + spaceW * Math.max(0, ws.length - 1),
          });
          lines.splice(0, 2, mk(wordsToRender.slice(0, bestSplit)), mk(wordsToRender.slice(bestSplit)));
        }
      }

      const lineH = capFontSize * capStyle.lineHeight;
      const padY = capStyle.bgOpacity > 0.01 ? 16 * unit : 8 * unit;
      const widestLine = Math.max(...lines.map((l) => l.width), 0);
      const boxW = Math.min(width * 0.94, widestLine + padX * 2);
      const boxH = lines.length * lineH + padY * 2;
      const centerY = (Math.max(8, Math.min(92, capStyle.verticalOffsetPct)) / 100) * height;
      const boxY = Math.max(12 * unit, Math.min(height - boxH - 12 * unit, centerY - boxH / 2));
      const boxX =
        capStyle.align === 'left'
          ? width * 0.06
          : capStyle.align === 'right'
            ? width * 0.94 - boxW
            : (width - boxW) / 2;

      const advanced = captionAdvancedStyle(capStyle);
      ctx.save();
      ctx.translate(width * advanced.xOffsetPct / 100, boxY + boxH / 2);
      ctx.scale(1, advanced.heightScale);
      ctx.translate(0, -(boxY + boxH / 2));
      ctx.globalAlpha = advanced.opacity;
      if (capStyle.bgOpacity > 0.01) {
        ctx.globalAlpha = advanced.opacity * Math.max(0, Math.min(1, capStyle.bgOpacity));
        ctx.fillStyle = capStyle.bgColor;
        drawRoundedRect(ctx, boxX, boxY, boxW, boxH, capStyle.borderRadiusPx * 1.4 * unit);
        ctx.fill();
        ctx.globalAlpha = advanced.opacity;
      }

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      lines.forEach((line, lineIdx) => {
        const rowY = boxY + padY + lineIdx * lineH + lineH / 2;
        let cursorX =
          capStyle.align === 'left'
            ? boxX + padX
            : capStyle.align === 'right'
              ? boxX + boxW - padX - line.width
              : boxX + (boxW - line.width) / 2;

        for (const word of line.words) {
          const pose=captionWordPose(capStyle.wordAnimation,word.index,frame.activeWordIndex,{localTimeSec:activeCaption.time,startSec:word.startSec,endSec:word.endSec});
          const isEmphasis = word.isManuallyHighlighted || word.isKeyword;
          const wWidth=wordWidth(word);
          if(!pose.visible){cursorX+=wWidth+spaceW;continue;}
          const textWidth=Math.max(1,wWidth-wordPad*2);
          const textX=cursorX+wordPad;
          ctx.save();
          ctx.globalAlpha*=pose.opacity;
          // Pill strength follows the word's emphasis curve (same value
          // the preview uses), so it fades in/out with the spoken word
          // instead of appearing at full strength for one frame.
          if (pose.pillAlpha > 0.001 && capStyle.activePillColor && capStyle.activePillColor !== 'transparent') {
            const alphaBeforePill = ctx.globalAlpha;
            ctx.globalAlpha = alphaBeforePill * pose.pillAlpha;
            ctx.fillStyle = capStyle.activePillColor;
            drawRoundedRect(
              ctx,
              cursorX - pillPad,
              rowY - capFontSize * 0.62,
              wWidth + pillPad * 2,
              capFontSize * 1.24,
              10 * unit
            );
            ctx.fill();
            ctx.globalAlpha = alphaBeforePill;
          }

          const liftY=pose.lift*unit;
          ctx.translate(textX+textWidth/2,rowY+liftY);
          ctx.scale(pose.scale,pose.scale);
          ctx.translate(-(textX+textWidth/2),-(rowY+liftY));
          if (capStyle.shadowStyle === 'soft') {
            ctx.shadowColor = 'rgba(0,0,0,0.75)';
            ctx.shadowBlur = 10 * unit;
            ctx.shadowOffsetY = 3 * unit;
          } else if (capStyle.shadowStyle === 'deep-3d') {
            ctx.shadowColor = 'rgba(0,0,0,0.92)';
            ctx.shadowBlur = 4 * unit;
            ctx.shadowOffsetY = 5 * unit;
          } else if (capStyle.shadowStyle === 'neon' && pose.emphasis > 0.001) {
            ctx.shadowColor = pillColorWithAlpha(capStyle.activeWordColor, pose.emphasis);
            ctx.shadowBlur = 18 * unit;
          }

          if (capStyle.strokeWidthPx > 0) {
            ctx.lineWidth = capStyle.strokeWidthPx * 2.1 * unit;
            ctx.strokeStyle = capStyle.strokeColor;
            ctx.lineJoin = 'round';
            ctx.strokeText(word.displayText, textX, rowY + liftY,textWidth);
          }

          // Colour rides the same emphasis curve as scale/pill (and as
          // preview): it blends in as the word is spoken and settles
          // back after it, instead of switching in a single frame.
          ctx.fillStyle = captionWordColor(
            isEmphasis ? capStyle.keywordColor : capStyle.textColor,
            capStyle.activeWordColor,
            pose.emphasis,
          );
          ctx.fillText(word.displayText, textX, rowY + liftY,textWidth);
          ctx.restore();

          cursorX += wWidth + spaceW;
        }
      });

      ctx.restore();
    }
  }

  }
}

export function drawSceneToCanvas(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  localTime: number,
  width: number,
  height: number,
  showCaptions: boolean,
  imageCache: Map<string, HTMLImageElement>,
  showSafeZone = false,
  captionStyle?: CaptionStyleConfig,
  // Presentation-only time; localTime still owns visibility/captions/camera.
  motionSceneTime = localTime
): void {
  const unit = Math.min(width, height) / 1080;

  // 1. Background
  ctx.save();
  const cameraPose = scene.cameraMotion?.enabled ? cameraAtTime(scene.cameraMotion, localTime, scene.duration) : undefined;
  if (cameraPose) { ctx.save(); applyCamera(ctx, cameraPose, width, height); }
  const bgRaster = backgroundRaster(scene, width, height, imageCache);
  if (bgRaster) ctx.drawImage(bgRaster, 0, 0);
  else { ctx.fillStyle = scene.backgroundColor || '#14171F'; ctx.fillRect(0, 0, width, height); }

  // Scene bridge entrance transition (supports all 8 visual gallery transitions).
  // Own save/restore: without a camera there was no save to pop, so the
  // entrance alpha/translate/clip/blur leaked onto the caption overlay.
  ctx.save();
  const transDur = getTransitionDuration(scene);
  const transProgress = transDur > 0 ? Math.min(1, localTime / transDur) : 1;
  if (transDur > 0 && transProgress < 1) {
    const frames = computeBridgeTransitionFrames(scene.transition, transProgress);
    const inc = frames.incoming;
    ctx.globalAlpha = Math.max(0, Math.min(1, inc.opacity));
    if (inc.clipInsetRightPct > 0.05) {
      const revealW = width * (1 - inc.clipInsetRightPct / 100);
      ctx.beginPath();
      ctx.rect(0, 0, Math.max(0, revealW), height);
      ctx.clip();
    }
    if (inc.translateXPct !== 0 || inc.translateYPct !== 0) {
      ctx.translate((inc.translateXPct / 100) * width, (inc.translateYPct / 100) * height);
    }
    if (inc.scale !== 1) {
      ctx.translate(width / 2, height / 2);
      ctx.scale(inc.scale, inc.scale);
      ctx.translate(-width / 2, -height / 2);
    }
    if (inc.blurPx > 0.1) {
      ctx.filter = `blur(${inc.blurPx.toFixed(1)}px)`;
    }
  }

  // 2. Elements sorted by zIndex (cached per immutable elements array)
  const sorted = sortedElements(scene.elements);
  for (const el of sorted) {
    if (!clipVisible(el, localTime, scene.duration)) continue;
    const window = clipWindow(el, scene.duration);
    const clock = clipMotionClock(window,motionSceneTime);
    const factor = cameraPose ? layerDepthFactor(scene, el) : 1;
    if (el.layerLink || factor !== 1) {
      ctx.save();
      try {
        if (cameraPose) applyDepthMotion(ctx, cameraPose, factor, width, height);
        if (el.layerLink) applyLinkedTransforms(ctx, scene, el, motionSceneTime, width, height, unit);
        drawElement(ctx, el, clock.time, clock.duration, width, height, unit, imageCache, (cameraPose?.zoom ?? 1) * factor);
      } finally { ctx.restore(); }
    } else drawElement(ctx, el, clock.time, clock.duration, width, height, unit, imageCache, cameraPose?.zoom ?? 1);
  }

  ctx.restore(); // entrance state
  if (scene.cameraMotion?.enabled) ctx.restore();

  // 3. Caption overlay: drawn after camera/entrance state is restored,
  // so a bridge transition never slides, blurs, clips or dips the
  // caption — preview keeps it fixed and export must match.
  if (showCaptions) drawSceneCaptionOverlay(ctx, scene, localTime, width, height, captionStyle);

  // 4. Optional Safe Zone Guide (for preview only)
  if (showSafeZone) {
    ctx.strokeStyle = 'rgba(255, 87, 34, 0.7)';
    ctx.lineWidth = Math.max(2, 2 * unit);
    ctx.setLineDash([10 * unit, 8 * unit]);
    ctx.strokeRect(width * 0.08, height * 0.1, width * 0.84, height * 0.72);
    ctx.setLineDash([]);
  }

  ctx.restore();
}

/*
 * Static-layer raster cache (preview/export frame path).
 * A settled layer's content does not depend on time: only its pose, opacity
 * and shown text do. Rasterizing it once to an offscreen canvas and blitting
 * per frame avoids re-running text layout, path building (vector documents,
 * topic icons, charts) and large-image resampling 60x/sec on integrated GPUs.
 * Safety rules keep output identical to direct drawing:
 *  - only at opacity 1 (group-vs-per-shape alpha would differ while fading);
 *  - never for time-dependent content (animated graphics, type motion,
 *    particles);
 *  - subpixel position is baked into the raster in 1/4px steps and the blit
 *    lands on integer pixels, so text is never bilinear-blurred;
 *  - raster scale buckets cover camera zoom / track scale so scaled layers
 *    stay sharp; fonts must be loaded or we draw directly.
 * Element identity is the cache owner: project state is immutable, edits
 * produce new element objects (same assumption as stageLayerCache).
 */
interface LayerRaster {
  canvas: HTMLCanvasElement; scale: number; dx: number; dy: number; padX: number; padTop: number;
  dw: number; dh: number; pixels: number; owner: CanvasElement; key: string;
}
const layerRasters = new WeakMap<CanvasElement, Map<string, LayerRaster>>();
const layerRasterLru = new Set<LayerRaster>();
let layerRasterPixels = 0;
const LAYER_RASTER_PIXEL_BUDGET = 16_000_000; // ~64MB ceiling, shared-memory GPU safe
const objectTokens = new WeakMap<object, number>();
let nextObjectToken = 1;
function objectToken(obj: object | undefined): number {
  if (!obj) return 0;
  let token = objectTokens.get(obj);
  if (!token) { token = nextObjectToken++; objectTokens.set(obj, token); }
  return token;
}
const typeMotionCache = new WeakMap<object, ReturnType<typeof normalizeTypeMotion>>();
function cachedTypeMotion(el: CanvasElement) {
  if (!el.typeMotion) return undefined;
  if (!typeMotionCache.has(el.typeMotion)) typeMotionCache.set(el.typeMotion, normalizeTypeMotion(el.typeMotion));
  return typeMotionCache.get(el.typeMotion);
}
const particleCache = new WeakMap<object, ReturnType<typeof normalizeParticles>>();
function cachedParticles(el: CanvasElement) {
  if (!el.particleForge) return undefined;
  if (!particleCache.has(el.particleForge)) particleCache.set(el.particleForge, normalizeParticles(el.particleForge));
  return particleCache.get(el.particleForge);
}
function rasterScaleFor(el: CanvasElement, cameraZoom: number, w: number, h: number): number {
  let needed = Math.max(1, cameraZoom);
  const scaleKeys = el.motionTracks?.scale;
  if (scaleKeys) for (const key of scaleKeys) needed = Math.max(needed, key.value);
  if (el.loopAnimation && el.loopAnimation !== 'none') needed = Math.max(needed, 1.1);
  const bucket = needed <= 1 ? 1 : needed <= 1.25 ? 1.25 : needed <= 1.5 ? 1.5 : needed <= 2 ? 2 : 3;
  // Cap any single layer so one full-frame layer cannot evict everything.
  return Math.min(bucket, Math.sqrt(6_000_000 / Math.max(1, w * h)) || 1);
}
function staticLayerRaster(
  el: CanvasElement, shownText: string, x: number, y: number, w: number, h: number,
  unit: number, imageCache: Map<string, HTMLImageElement>, cameraZoom: number, localTime: number
): LayerRaster | null {
  if (typeof document === 'undefined' || !(w > 0 && h > 0)) return null;
  if (el.type === 'animated-graphic'||el.mediaKind==='video'||el.documentaryAnnotation?.reveal) return null;
  if ((el.type === 'heading' || el.type === 'body') && cachedTypeMotion(el)) return null;
  if (el.type === 'shape' && cachedParticles(el)) return null;
  if (typeof document.fonts !== 'undefined' && document.fonts.status !== 'loaded') return null;
  let ix = Math.floor(x), iy = Math.floor(y);
  let qx = Math.round((x - ix) * 4) / 4, qy = Math.round((y - iy) * 4) / 4;
  if (qx === 1) { ix++; qx = 0; }
  if (qy === 1) { iy++; qy = 0; }
  const img = el.imageUrl ? imageCache.get(el.imageUrl) : undefined;
  const key = `${w.toFixed(2)}x${h.toFixed(2)}|${unit}|${qx},${qy}|${shownText}|${img ? objectToken(img) : 0}|${objectToken(el.vectorForge)}`;
  const scale = rasterScaleFor(el, cameraZoom, w, h);
  let byKey = layerRasters.get(el);
  const existing = byKey?.get(key);
  if (existing && existing.scale >= scale) {
    layerRasterLru.delete(existing); layerRasterLru.add(existing);
    return { ...existing, dx: ix - existing.padX, dy: iy - existing.padTop };
  }
  const padX = Math.ceil(40 * unit) + 6;
  const padTop = padX;
  const padBottom = padTop + (el.type === 'heading' || el.type === 'body' || el.type === 'callout' || el.type === 'chat-bubble' ? Math.ceil(h) : 0);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil((w + padX * 2) * scale));
  canvas.height = Math.max(1, Math.ceil((h + padTop + padBottom) * scale));
  const rctx = canvas.getContext('2d');
  if (!rctx) return null;
  rctx.scale(scale, scale);
  drawElementContent(rctx, el, padX + qx, padTop + qy, w, h, unit, shownText, localTime, imageCache, 1);
  const entry: LayerRaster = {
    canvas, scale, dx: ix - padX, dy: iy - padTop, padX, padTop, dw: canvas.width / scale, dh: canvas.height / scale,
    pixels: canvas.width * canvas.height, owner: el, key,
  };
  if (existing) { layerRasterLru.delete(existing); layerRasterPixels -= existing.pixels; }
  if (!byKey) { byKey = new Map(); layerRasters.set(el, byKey); }
  byKey.set(key, entry);
  layerRasterLru.add(entry);
  layerRasterPixels += entry.pixels;
  while (layerRasterPixels > LAYER_RASTER_PIXEL_BUDGET && layerRasterLru.size > 1) {
    const oldest = layerRasterLru.values().next().value as LayerRaster;
    layerRasterLru.delete(oldest);
    layerRasterPixels -= oldest.pixels;
    layerRasters.get(oldest.owner)?.delete(oldest.key);
  }
  return entry;
}

function drawElement(
  ctx: CanvasRenderingContext2D,
  el: CanvasElement,
  localTime: number,
  sceneDuration: number,
  stageW: number,
  stageH: number,
  unit: number,
  imageCache: Map<string, HTMLImageElement>,
  cameraZoom = 1
): void {
  if (el.hidden) return;
  const pose = motionPose(el, localTime, sceneDuration);
  const anim = computeElementAnimationState({...el, opacity:pose.opacity}, localTime, sceneDuration);
  if (anim.opacity <= 0.01) return;

  const x = (pose.x / 100) * stageW;
  const y = (pose.y / 100) * stageH;
  const w = (el.width / 100) * stageW;
  const h = (el.height / 100) * stageH;

  ctx.save();
  ctx.globalAlpha = anim.opacity;
  // Entrance blur parity: preview renders anim.blurPx as a CSS
  // filter (blur-in racks 6px -> 0 while fading in, and directed
  // scenes cast it), but the exporter never applied it — the
  // exported layer was sharp from its first visible frame while
  // preview showed a focus pull. Same threshold as preview,
  // scaled by unit like translate so the blur reads the same at
  // any export resolution. Every other anim channel (opacity,
  // translate, scale, rotation, typewriter length) already
  // crossed over; blur was the one left behind.
  if (anim.blurPx > 0.2) ctx.filter = `blur(${(anim.blurPx * unit).toFixed(2)}px)`;
  const cx = x + w / 2;
  const cy = y + h / 2;
  ctx.translate(cx + anim.translateX * unit, cy + anim.translateY * unit);
  const totalRot = pose.rotation + anim.rotationDelta;
  if (totalRot) {
    ctx.rotate((totalRot * Math.PI) / 180);
  }
  // Flip mirrors about the centre exactly as preview's CSS
  // scale does (rotate first, then mirror in the rotated
  // frame) — the box and raster cache are untouched, only
  // the drawn artwork mirrors.
  ctx.scale(anim.scale * pose.scale * (el.flipX ? -1 : 1),
    anim.scale * pose.scale * (el.flipY ? -1 : 1));
  ctx.translate(-cx, -cy);

  const rawText = el.text ?? '';
  const shownText =
    anim.visibleTextLength !== undefined ? rawText.slice(0, anim.visibleTextLength) : rawText;

  // Time-variant native route geometry cannot use the static layer
  // raster cache. Render directly in the same linked parent transform.
  if(el.routeReveal&&el.vectorForge&&(!el.reservedMedia||!el.imageUrl)){
    const doc=routeRevealDocument(el.vectorForge,el.routeReveal,sceneDuration>0?localTime/sceneDuration:1);
    if(doc)drawVector(ctx,doc,x,y,w,h);
    ctx.restore();
    return;
  }
  const raster = anim.opacity >= 0.999
    ? staticLayerRaster(el, shownText, x, y, w, h, unit, imageCache, cameraZoom, localTime)
    : null;
  if (raster) ctx.drawImage(raster.canvas, raster.dx, raster.dy, raster.dw, raster.dh);
  else drawElementContent(ctx, el, x, y, w, h, unit, shownText, localTime, imageCache, anim.opacity);
  ctx.restore();
}

function drawElementContent(
  ctx: CanvasRenderingContext2D,
  el: CanvasElement,
  x: number,
  y: number,
  w: number,
  h: number,
  unit: number,
  shownText: string,
  localTime: number,
  imageCache: Map<string, HTMLImageElement>,
  baseAlpha: number
): void {
  const rawText = el.text ?? '';
  switch (el.type) {
    case 'heading': {
      const fSize = metricFontAtScale(ctx,el,rawText,unit,w);
      const casedText = applyLayerTextCase(el, shownText);
      const casedRaw = applyLayerTextCase(el, rawText);
      ctx.font = layerCanvasFont(el, `700 ${fSize}px "Plus Jakarta Sans", sans-serif`);
      setCanvasLetterSpacing(ctx, el, fSize);
      ctx.fillStyle = el.color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const typeMotion = cachedTypeMotion(el);
      if (typeMotion) { ctx.save(); drawTypeMotion(ctx, casedRaw, x, y, w, fSize, fSize * resolvedLayerLineHeight(el), localTime - Math.max(0, el.delay ?? 0), typeMotion, unit, el.textAlign); ctx.restore(); }
      else {
      const lines = wrapLines(ctx, casedText, w);
      lines.forEach((line, idx) => {
        const left=x+(el.textAlign==='center'?Math.max(0,w-ctx.measureText(line).width)/2:el.textAlign==='right'?Math.max(0,w-ctx.measureText(line).width):0);
        ctx.fillText(line, left, y + idx * fSize * resolvedLayerLineHeight(el));
      });
      }
      ctx.letterSpacing = '0px';
      break;
    }

    case 'body': {
      const fSize = Math.round(el.fontSize * 1.15 * unit);
      const casedText = applyLayerTextCase(el, shownText);
      const casedRaw = applyLayerTextCase(el, rawText);
      ctx.font = layerCanvasFont(el, `400 ${fSize}px "DM Sans", sans-serif`);
      setCanvasLetterSpacing(ctx, el, fSize);
      ctx.fillStyle = el.color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const typeMotion = cachedTypeMotion(el);
      if (typeMotion) { ctx.save(); drawTypeMotion(ctx, casedRaw, x, y, w, fSize, fSize * resolvedLayerLineHeight(el), localTime - Math.max(0, el.delay ?? 0), typeMotion, unit, el.textAlign); ctx.restore(); }
      else {
      const lines = wrapLines(ctx, casedText, w);
      lines.forEach((line, idx) => {
        const left=x+(el.textAlign==='center'?Math.max(0,w-ctx.measureText(line).width)/2:el.textAlign==='right'?Math.max(0,w-ctx.measureText(line).width):0);
        ctx.fillText(line, left, y + idx * fSize * resolvedLayerLineHeight(el));
      });
      }
      ctx.letterSpacing = '0px';
      break;
    }

    case 'callout': {
      ctx.fillStyle = el.bgColor || '#1E232E';
      drawRoundedRect(ctx, x, y, w, h, 20 * unit);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = Math.max(1, 1.5 * unit);
      ctx.stroke();

      const titleSize = Math.round(el.fontSize * 1.1 * unit);
      ctx.font = layerCanvasFont(el, `700 ${titleSize}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = el.color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(shownText, x + 24 * unit, y + 20 * unit, w - 48 * unit);

      if (el.subtext) {
        const subSize = Math.round(el.fontSize * 0.82 * unit);
        ctx.font = layerCanvasFont(el, `400 ${subSize}px "DM Sans", sans-serif`);
        ctx.fillStyle = 'rgba(244,246,248,0.82)';
        const lines = wrapLines(ctx, el.subtext, w - 48 * unit);
        lines.slice(0, 2).forEach((l, i) => {
          ctx.fillText(l, x + 24 * unit, y + 26 * unit + titleSize * 1.2 + i * subSize * 1.3);
        });
      }
      break;
    }

    case 'metric': {
      ctx.fillStyle = el.bgColor || '#1B1F29';
      drawRoundedRect(ctx, x, y, w, h, 22 * unit);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = Math.max(1, 1.5 * unit);
      ctx.stroke();

      const valSize = Math.round(el.fontSize * 1.25 * unit);
      ctx.font = layerCanvasFont(el, `800 ${valSize}px "JetBrains Mono", monospace`);
      ctx.fillStyle = el.color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(el.accentValue || '+100%', x + 26 * unit, y + 22 * unit, w - 52 * unit);

      const labelSize = Math.round(22 * unit);
      ctx.font = layerCanvasFont(el, `600 ${labelSize}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = '#F4F6F8';
      ctx.fillText(shownText, x + 26 * unit, y + 28 * unit + valSize * 1.1, w - 52 * unit);

      if (el.subtext) {
        const subSize = Math.round(16 * unit);
        ctx.font = layerCanvasFont(el, `400 ${subSize}px "DM Sans", sans-serif`);
        ctx.fillStyle = '#9AA3B2';
        ctx.fillText(el.subtext, x + 26 * unit, y + 34 * unit + valSize * 1.1 + labelSize * 1.2, w - 52 * unit);
      }
      break;
    }

    case 'step-badge': {
      ctx.fillStyle = el.bgColor || '#1D222D';
      drawRoundedRect(ctx, x, y, w, h, 16 * unit);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = Math.max(1, 1.5 * unit);
      ctx.stroke();

      const badgeSize = Math.min(h * 0.68, 52 * unit);
      ctx.fillStyle = el.color;
      drawRoundedRect(ctx, x + 16 * unit, y + (h - badgeSize) / 2, badgeSize, badgeSize, 12 * unit);
      ctx.fill();

      ctx.font = layerCanvasFont(el, `700 ${Math.round(badgeSize * 0.44)}px "JetBrains Mono", monospace`);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(el.accentValue || '01', x + 16 * unit + badgeSize / 2, y + h / 2);

      const textSize = Math.round(el.fontSize * 1.05 * unit);
      ctx.font = layerCanvasFont(el, `600 ${textSize}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = '#F4F6F8';
      ctx.textAlign = 'left';
      ctx.fillText(shownText, x + 28 * unit + badgeSize, y + h / 2, w - badgeSize - 42 * unit);
      break;
    }

    case 'chart': {
      ctx.fillStyle = el.bgColor || '#1A1F29';
      drawRoundedRect(ctx, x, y, w, h, 22 * unit);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = Math.max(1, 1.5 * unit);
      ctx.stroke();

      const titleSize = Math.round(20 * unit);
      ctx.font = layerCanvasFont(el, `600 ${titleSize}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = '#F4F6F8';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(shownText, x + 24 * unit, y + 20 * unit);

      const vals = el.chartValues ?? [35, 55, 78, 96];
      const labels = el.chartLabels ?? ['W1', 'W2', 'W3', 'W4'];
      const chartTop = y + 64 * unit;
      const chartH = h - 104 * unit;
      const gap = 18 * unit;
      const barW = (w - 48 * unit - gap * (vals.length - 1)) / vals.length;

      vals.forEach((v, idx) => {
        const barH = Math.max(8 * unit, (v / 100) * chartH);
        const bx = x + 24 * unit + idx * (barW + gap);
        const by = chartTop + (chartH - barH);
        ctx.fillStyle = idx === vals.length - 1 ? el.color : 'rgba(244,246,248,0.22)';
        drawRoundedRect(ctx, bx, by, barW, barH, 8 * unit);
        ctx.fill();

        ctx.font = layerCanvasFont(el, `500 ${Math.round(15 * unit)}px "JetBrains Mono", monospace`);
        ctx.fillStyle = '#9AA3B2';
        ctx.textAlign = 'center';
        ctx.fillText(labels[idx] ?? `B${idx + 1}`, bx + barW / 2, chartTop + chartH + 10 * unit);
      });
      break;
    }

    case 'device-frame': {
      ctx.fillStyle = el.bgColor || '#0F1115';
      drawRoundedRect(ctx, x, y, w, h, 32 * unit);
      ctx.fill();
      ctx.strokeStyle = '#3D4557';
      ctx.lineWidth = Math.max(2, 5 * unit);
      ctx.stroke();

      // Inner screen
      ctx.fillStyle = '#191D26';
      drawRoundedRect(ctx, x + 12 * unit, y + 22 * unit, w - 24 * unit, h - 44 * unit, 22 * unit);
      ctx.fill();

      // Camera punch hole
      ctx.fillStyle = '#0F1115';
      ctx.beginPath();
      ctx.arc(x + w / 2, y + 36 * unit, 6 * unit, 0, Math.PI * 2);
      ctx.fill();

      // Accent header card inside phone
      ctx.fillStyle = el.color;
      drawRoundedRect(ctx, x + 26 * unit, y + 60 * unit, w - 52 * unit, h * 0.24, 16 * unit);
      ctx.fill();

      ctx.font = layerCanvasFont(el, `700 ${Math.round(20 * unit)}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(shownText, x + 38 * unit, y + 76 * unit, w - 76 * unit);

      if (el.subtext) {
        ctx.font = layerCanvasFont(el, `400 ${Math.round(16 * unit)}px "DM Sans", sans-serif`);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText(el.subtext, x + 28 * unit, y + 80 * unit + h * 0.25, w - 56 * unit);
      }
      break;
    }

    case 'shape': {
      // Particle clock starts at the layer's cue (delay), like
      // preview's graphicTime and the animated-graphic/type-motion
      // clocks below. Feeding raw localTime pre-rolled the effect
      // by the whole delay in export only: a burst cued at 3s was
      // already dead (alpha 0) on its first exported frame while
      // preview ignited it on the spoken word, and looping kinds
      // (rain/snow) exported phase-shifted from the preview.
      if (cachedParticles(el)) { drawParticles(ctx,el.particleForge!,Math.max(0,localTime-el.delay),x,y,w,h); break; }
      ctx.strokeStyle = el.color;
      ctx.fillStyle = el.color;
      ctx.lineWidth = Math.max(3, 8 * unit);
      if (el.shapeKind === 'arrow') {
        const midY = y + h / 2;
        ctx.beginPath();
        ctx.moveTo(x, midY);
        ctx.lineTo(x + w - 24 * unit, midY);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + w, midY);
        ctx.lineTo(x + w - 28 * unit, midY - 16 * unit);
        ctx.lineTo(x + w - 28 * unit, midY + 16 * unit);
        ctx.closePath();
        ctx.fill();
      } else if(el.shapeKind==='circle'){
        ctx.beginPath();ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2);ctx.fill();
      } else {
        drawRoundedRect(ctx, x, y, w, h, Math.min(4*unit,w/2,h/2));
        ctx.fill();
      }
      break;
    }

    case 'image': {
      if(el.reservedMedia&&!el.imageUrl&&!el.vectorForge)break;
      if (el.vectorForge&&(!el.reservedMedia||!el.imageUrl)) {
        const reveal=el.documentaryAnnotation?.reveal;
        if(reveal){const f=documentaryRevealFraction(el.documentaryAnnotation,Math.max(0,localTime-el.delay));if(f<=0)break;
          ctx.save();ctx.beginPath();ctx.rect(reveal.direction==='rtl'?x+w*(1-f):x,y,w*f,h);ctx.clip();drawVector(ctx,el.vectorForge,x,y,w,h);ctx.restore();}
        else drawVector(ctx,el.vectorForge,x,y,w,h);
        break;
      }
      if(el.diagram){
        const img=el.imageUrl?imageCache.get(el.imageUrl):undefined;
        if(img?.width&&img?.height){
          drawDiagramImage(ctx,img,x,y,w,h,Boolean(el.fullBleed),Boolean(el.vectorGraphic&&el.diagramFit==='fill'));
        }
        break;
      }
      ctx.save();
      if(el.reservedMedia){ctx.beginPath();ctx.rect(x,y,w,h);}else drawRoundedRect(ctx, x, y, w, h, 20 * unit);
      ctx.clip();
      const video=el.mediaKind==='video'?slotVideoDecoders.get(imageCache)?.get(el.id):undefined;
      const img = video??(el.imageUrl ? imageCache.get(el.imageUrl) : undefined);
      if (img) {
        const iw=video?video.videoWidth:(img as HTMLImageElement).width,ih=video?video.videoHeight:(img as HTMLImageElement).height;
        if(el.documentaryMedia){
          const {crop,outer}=documentaryCoverGeometry(el.documentaryMedia,w/h,iw,ih);
          ctx.drawImage(img,crop.x*iw,crop.y*ih,crop.width*iw,crop.height*ih,x+outer.left*w/100,y+outer.top*h/100,outer.width*w/100,outer.height*h/100);
          ctx.restore();break;
        }
        const imgR = iw / ih;
        const boxR = w / h;
        let dw = w;
        let dh = h;
        let ox = x;
        let oy = y;
        if (imgR > boxR) {
          dw = h * imgR;
          ox = x - (dw - w) / 2;
        } else {
          dh = w / imgR;
          oy = y - (dh - h) / 2;
        }
        ctx.drawImage(img, ox, oy, dw, dh);
      } else if(!el.reservedMedia) {
        ctx.fillStyle = '#222631';
        ctx.fillRect(x, y, w, h);
      }
      ctx.restore();
      if(el.reservedMedia)break;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = Math.max(1, 2 * unit);
      drawRoundedRect(ctx, x, y, w, h, 20 * unit);
      ctx.stroke();
      break;
    }

    case 'donut-chart': {
      ctx.fillStyle = el.bgColor || '#171E20';
      drawRoundedRect(ctx, x, y, w, h, 22 * unit);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = Math.max(1, 1.5 * unit);
      ctx.stroke();

      const pct = Math.min(100, Math.max(5, el.chartValues?.[0] ?? 80));
      const r = Math.min(w, h) * 0.28;
      const ringCx = x + w / 2;
      const ringCy = y + h * 0.44;
      ctx.lineWidth = Math.max(4, 14 * unit);
      ctx.strokeStyle = 'rgba(244,246,248,0.14)';
      ctx.beginPath();
      ctx.arc(ringCx, ringCy, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = el.color;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ringCx, ringCy, r, -Math.PI / 2, -Math.PI / 2 + (pct / 100) * Math.PI * 2);
      ctx.stroke();

      ctx.font = layerCanvasFont(el, `700 ${Math.round(28 * unit)}px "JetBrains Mono", monospace`);
      ctx.fillStyle = '#F4F6F8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(el.accentValue || `${pct}%`, ringCx, ringCy);

      ctx.font = layerCanvasFont(el, `600 ${Math.round(18 * unit)}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillText(shownText, ringCx, y + h - 26 * unit, w - 32 * unit);
      break;
    }

    case 'line-chart': {
      ctx.fillStyle = el.bgColor || '#191B22';
      drawRoundedRect(ctx, x, y, w, h, 22 * unit);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = Math.max(1, 1.5 * unit);
      ctx.stroke();

      ctx.font = layerCanvasFont(el, `600 ${Math.round(20 * unit)}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = '#F4F6F8';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(shownText, x + 24 * unit, y + 20 * unit);

      if (el.accentValue) {
        ctx.font = layerCanvasFont(el, `700 ${Math.round(22 * unit)}px "JetBrains Mono", monospace`);
        ctx.fillStyle = el.color;
        ctx.textAlign = 'right';
        ctx.fillText(el.accentValue, x + w - 24 * unit, y + 18 * unit);
      }

      const vals = el.chartValues ?? [22, 38, 52, 74, 95];
      const padX = 28 * unit;
      const topY = y + 66 * unit;
      const plotH = h - 98 * unit;
      const plotW = w - padX * 2;
      ctx.beginPath();
      vals.forEach((v, idx) => {
        const px = x + padX + (idx / Math.max(1, vals.length - 1)) * plotW;
        const py = topY + plotH - (Math.min(100, Math.max(5, v)) / 100) * plotH;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = el.color;
      ctx.lineWidth = Math.max(2, 5 * unit);
      ctx.lineJoin = 'round';
      ctx.stroke();
      break;
    }

    case 'progress-bar': {
      ctx.fillStyle = el.bgColor || '#1B1F29';
      drawRoundedRect(ctx, x, y, w, h, 18 * unit);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = Math.max(1, 1.5 * unit);
      ctx.stroke();

      const pct = Math.min(100, Math.max(5, el.chartValues?.[0] ?? 75));
      ctx.font = layerCanvasFont(el, `600 ${Math.round(20 * unit)}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = '#F4F6F8';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(shownText, x + 22 * unit, y + 18 * unit);

      ctx.font = layerCanvasFont(el, `700 ${Math.round(20 * unit)}px "JetBrains Mono", monospace`);
      ctx.fillStyle = el.color;
      ctx.textAlign = 'right';
      ctx.fillText(el.accentValue || `${pct}%`, x + w - 22 * unit, y + 18 * unit);

      const barY = y + h - 32 * unit;
      const barW = w - 44 * unit;
      ctx.fillStyle = 'rgba(244,246,248,0.14)';
      drawRoundedRect(ctx, x + 22 * unit, barY, barW, 14 * unit, 7 * unit);
      ctx.fill();
      ctx.fillStyle = el.color;
      drawRoundedRect(ctx, x + 22 * unit, barY, barW * (pct / 100), 14 * unit, 7 * unit);
      ctx.fill();
      break;
    }

    case 'checklist': {
      ctx.fillStyle = el.bgColor || '#171C24';
      drawRoundedRect(ctx, x, y, w, h, 20 * unit);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = Math.max(1, 1.5 * unit);
      ctx.stroke();

      ctx.font = layerCanvasFont(el, `700 ${Math.round(22 * unit)}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = '#F4F6F8';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(shownText, x + 24 * unit, y + 20 * unit, w - 48 * unit);

      const rows = el.listItems ?? ['Fast setup', 'Editable motion blocks', 'Direct export'];
      rows.slice(0, 3).forEach((row, idx) => {
        const ry = y + 64 * unit + idx * 36 * unit;
        ctx.fillStyle = el.color;
        ctx.beginPath();
        ctx.arc(x + 32 * unit, ry + 10 * unit, 7 * unit, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = layerCanvasFont(el, `400 ${Math.round(18 * unit)}px "DM Sans", sans-serif`);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText(row, x + 50 * unit, ry, w - 70 * unit);
      });
      break;
    }

    case 'comparison': {
      ctx.fillStyle = el.bgColor || '#1B1F29';
      drawRoundedRect(ctx, x, y, w, h, 20 * unit);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = Math.max(1, 1.5 * unit);
      ctx.stroke();

      ctx.font = layerCanvasFont(el, `600 ${Math.round(20 * unit)}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = '#F4F6F8';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(shownText, x + 22 * unit, y + 18 * unit, w - 44 * unit);

      const colW = (w - 56 * unit) / 2;
      const boxY = y + 58 * unit;
      const boxH = h - 76 * unit;
      ctx.fillStyle = 'rgba(244,246,248,0.06)';
      drawRoundedRect(ctx, x + 20 * unit, boxY, colW, boxH, 12 * unit);
      ctx.fill();
      ctx.fillStyle = '#9AA3B2';
      ctx.font = layerCanvasFont(el, `500 ${Math.round(18 * unit)}px "DM Sans", sans-serif`);
      ctx.fillText(el.subtext || 'Before', x + 32 * unit, boxY + 18 * unit, colW - 24 * unit);

      ctx.fillStyle = el.color;
      drawRoundedRect(ctx, x + 36 * unit + colW, boxY, colW, boxH, 12 * unit);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = layerCanvasFont(el, `700 ${Math.round(19 * unit)}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillText(el.accentValue || 'After', x + 48 * unit + colW, boxY + 18 * unit, colW - 24 * unit);
      break;
    }

    case 'vector-icon': {
      ctx.fillStyle = el.bgColor || '#1B1F29';
      drawRoundedRect(ctx, x, y, w, h, 22 * unit);
      ctx.fill();
      ctx.strokeStyle = el.color;
      ctx.lineWidth = Math.max(1.5, 2 * unit);
      ctx.stroke();

      const iconSize = Math.min(w,h) * .62;
      if (!drawTopicIcon(ctx, el.lucideIconName, x+(w-iconSize)/2,y+(h-iconSize)/2,iconSize,el.color)) {
        ctx.fillStyle = el.color;
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h * 0.42, Math.min(w, h) * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.font = layerCanvasFont(el, `600 ${Math.round(16 * unit)}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = '#F4F6F8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shownText, x + w / 2, y + h * 0.78, w - 16 * unit);
      break;
    }

    case 'animated-graphic': {
      drawAnimatedGraphic(ctx, el, Math.max(0, localTime - el.delay), x, y, w, h);
      break;
    }

    case 'pattern-visual': {
      ctx.fillStyle = el.bgColor || '#141821';
      drawRoundedRect(ctx, x, y, w, h, 20 * unit);
      ctx.fill();
      ctx.strokeStyle = el.color;
      ctx.globalAlpha = baseAlpha * 0.45;
      ctx.lineWidth = Math.max(1, 2 * unit);
      for (let i = 1; i <= 4; i++) {
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h / 2, (Math.min(w, h) * 0.11) * i, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = baseAlpha;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      drawRoundedRect(ctx, x, y, w, h, 20 * unit);
      ctx.stroke();
      break;
    }

    case 'ui-toast': {
      ctx.fillStyle = el.bgColor || '#1B1F29';
      drawRoundedRect(ctx, x, y, w, h, 18 * unit);
      ctx.fill();
      ctx.strokeStyle = el.color;
      ctx.lineWidth = Math.max(1.5, 2 * unit);
      ctx.stroke();

      ctx.fillStyle = el.color;
      ctx.beginPath();
      ctx.arc(x + 28 * unit, y + h / 2, 10 * unit, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = layerCanvasFont(el, `700 ${Math.round(20 * unit)}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = '#F4F6F8';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(shownText, x + 52 * unit, y + 18 * unit, w - 70 * unit);
      if (el.subtext) {
        ctx.font = layerCanvasFont(el, `400 ${Math.round(16 * unit)}px "DM Sans", sans-serif`);
        ctx.fillStyle = '#9AA3B2';
        ctx.fillText(el.subtext, x + 52 * unit, y + 46 * unit, w - 70 * unit);
      }
      break;
    }

    case 'funnel-chart': {
      ctx.fillStyle = el.bgColor || '#1A1F29';
      drawRoundedRect(ctx, x, y, w, h, 20 * unit);
      ctx.fill();
      ctx.font = layerCanvasFont(el, `600 ${Math.round(20 * unit)}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = '#F4F6F8';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(shownText, x + 22 * unit, y + 18 * unit, w - 44 * unit);

      const vals = el.chartValues ?? [100, 62, 28];
      const labels = el.chartLabels ?? ['Top', 'Mid', 'End'];
      vals.slice(0, 3).forEach((v, idx) => {
        const ry = y + 60 * unit + idx * 42 * unit;
        ctx.font = layerCanvasFont(el, `500 ${Math.round(15 * unit)}px "DM Sans", sans-serif`);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillText(labels[idx] ?? `S${idx + 1}`, x + 22 * unit, ry);
        const barX = x + 130 * unit;
        const maxBarW = Math.max(40, w - 160 * unit);
        ctx.fillStyle = 'rgba(244,246,248,0.12)';
        drawRoundedRect(ctx, barX, ry + 2 * unit, maxBarW, 18 * unit, 6 * unit);
        ctx.fill();
        ctx.fillStyle = el.color;
        drawRoundedRect(ctx, barX, ry + 2 * unit, maxBarW * (Math.min(100, v) / 100), 18 * unit, 6 * unit);
        ctx.fill();
      });
      break;
    }

    case 'stat-pair': {
      ctx.fillStyle = el.bgColor || '#1B1F29';
      drawRoundedRect(ctx, x, y, w, h, 20 * unit);
      ctx.fill();
      ctx.font = layerCanvasFont(el, `600 ${Math.round(20 * unit)}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = '#F4F6F8';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(shownText, x + 22 * unit, y + 18 * unit, w - 44 * unit);
      const colW = (w - 56 * unit) / 2;
      const by = y + 58 * unit;
      const bh = h - 76 * unit;
      ctx.fillStyle = 'rgba(244,246,248,0.08)';
      drawRoundedRect(ctx, x + 20 * unit, by, colW, bh, 12 * unit);
      ctx.fill();
      ctx.fillStyle = '#CBD5E1';
      ctx.font = layerCanvasFont(el, `600 ${Math.round(20 * unit)}px "JetBrains Mono", monospace`);
      ctx.fillText(el.subtext || 'Base', x + 32 * unit, by + 22 * unit, colW - 24 * unit);

      ctx.fillStyle = el.color;
      drawRoundedRect(ctx, x + 36 * unit + colW, by, colW, bh, 12 * unit);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(el.accentValue || '+90%', x + 48 * unit + colW, by + 22 * unit, colW - 24 * unit);
      break;
    }

    case 'process-flow': {
      ctx.fillStyle = el.bgColor || '#171C24';
      drawRoundedRect(ctx, x, y, w, h, 20 * unit);
      ctx.fill();
      ctx.font = layerCanvasFont(el, `600 ${Math.round(20 * unit)}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = '#F4F6F8';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(shownText, x + 22 * unit, y + 18 * unit, w - 44 * unit);
      const steps = el.listItems ?? ['Step 1', 'Step 2', 'Step 3'];
      const nodeW = (w - 84 * unit) / 3;
      const ny = y + 58 * unit;
      const nh = h - 76 * unit;
      steps.slice(0, 3).forEach((step, idx) => {
        const nx = x + 22 * unit + idx * (nodeW + 20 * unit);
        ctx.fillStyle = idx === 2 ? el.color : 'rgba(255,255,255,0.08)';
        drawRoundedRect(ctx, nx, ny, nodeW, nh, 12 * unit);
        ctx.fill();
        ctx.fillStyle = '#F4F6F8';
        ctx.font = layerCanvasFont(el, `600 ${Math.round(17 * unit)}px "Plus Jakarta Sans", sans-serif`);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(step, nx + nodeW / 2, ny + nh / 2, nodeW - 14 * unit);
      });
      break;
    }

    case 'browser-card': {
      ctx.fillStyle = el.bgColor || '#161A23';
      drawRoundedRect(ctx, x, y, w, h, 18 * unit);
      ctx.fill();
      ctx.fillStyle = '#1F2532';
      drawRoundedRect(ctx, x, y, w, 40 * unit, 18 * unit);
      ctx.fill();
      ctx.font = layerCanvasFont(el, `500 ${Math.round(14 * unit)}px "JetBrains Mono", monospace`);
      ctx.fillStyle = '#9AA3B2';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(el.accentValue || 'app.kinocraft.io', x + 56 * unit, y + 20 * unit, w - 76 * unit);
      ctx.font = layerCanvasFont(el, `700 ${Math.round(22 * unit)}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillStyle = '#F4F6F8';
      ctx.textBaseline = 'top';
      ctx.fillText(shownText, x + 24 * unit, y + 58 * unit, w - 48 * unit);
      if (el.subtext) {
        ctx.font = layerCanvasFont(el, `400 ${Math.round(16 * unit)}px "DM Sans", sans-serif`);
        ctx.fillStyle = '#9AA3B2';
        ctx.fillText(el.subtext, x + 24 * unit, y + 92 * unit, w - 48 * unit);
      }
      break;
    }

    case 'chat-bubble': {
      ctx.fillStyle = el.bgColor || '#1B1F29';
      drawRoundedRect(ctx, x, y, w, h, 22 * unit);
      ctx.fill();
      ctx.strokeStyle = el.color;
      ctx.lineWidth = Math.max(1.5, 2 * unit);
      ctx.stroke();
      ctx.font = layerCanvasFont(el, `700 ${Math.round(16 * unit)}px "JetBrains Mono", monospace`);
      ctx.fillStyle = el.color;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(el.accentValue || '5.0 ★', x + w - 22 * unit, y + 18 * unit);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = layerCanvasFont(el, `600 ${Math.round(16 * unit)}px "Plus Jakarta Sans", sans-serif`);
      ctx.fillText(el.subtext || 'Creator', x + 22 * unit, y + 18 * unit);
      ctx.fillStyle = '#F4F6F8';
      ctx.font = layerCanvasFont(el, `400 ${Math.round(18 * unit)}px "DM Sans", sans-serif`);
      const lines = wrapLines(ctx, `"${shownText}"`, w - 44 * unit);
      lines.slice(0, 2).forEach((l, i) => {
        ctx.fillText(l, x + 22 * unit, y + 50 * unit + i * 24 * unit);
      });
      break;
    }

    case 'graphic-shape': {
      if (el.badgeStyle === 'card') {
        ctx.fillStyle = el.bgColor || '#1B1F29';
        drawRoundedRect(ctx, x, y, w, h, 18 * unit);
        ctx.fill();
      }
      ctx.strokeStyle = el.color;
      ctx.fillStyle = el.color;
      ctx.lineWidth = Math.max(3, 6 * unit);
      drawRoundedRect(ctx, x + w * 0.18, y + h * 0.22, w * 0.64, h * 0.56, 16 * unit);
      ctx.stroke();
      break;
    }
  }
}

const transitionBuffers = new WeakMap<CanvasRenderingContext2D, HTMLCanvasElement>();

/** Evaluate a complete composited frame at an explicit project timestamp. */
// Actual video slots use muted source frames on the layer's own clip
// clock, not a poster, wall clock, or a second narration audio track.
const slotVideoDecoders=new WeakMap<Map<string,HTMLImageElement>,Map<string,HTMLVideoElement>>();
export function projectHasVideoSlots(project:VideoProject):boolean{return project.scenes.some(s=>s.elements.some(e=>!e.hidden&&e.mediaKind==='video'&&!!e.imageUrl));}
export function releaseSlotVideos(images:Map<string,HTMLImageElement>){const map=slotVideoDecoders.get(images);if(map){for(const v of map.values()){v.pause();v.removeAttribute('src');v.load();}map.clear();slotVideoDecoders.delete(images);}}
function waitMedia(v:HTMLVideoElement,event:string,action:()=>void,signal?:AbortSignal):Promise<void>{
 return new Promise((resolve,reject)=>{let timer:ReturnType<typeof setTimeout>;const clear=()=>{clearTimeout(timer);v.removeEventListener(event,done);v.removeEventListener('error',fail);signal?.removeEventListener('abort',abort);};const done=()=>{clear();resolve();};const fail=()=>{clear();reject(Error('Video slot decode failed'));};const abort=()=>{clear();reject(signal?.reason??Error('Export cancelled'));};timer=setTimeout(fail,10000);v.addEventListener(event,done,{once:true});v.addEventListener('error',fail,{once:true});signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();else action();});
}
export async function prepareSlotVideoFrames(project:VideoProject,time:number,images:Map<string,HTMLImageElement>,signal?:AbortSignal){
 if(!projectHasVideoSlots(project))return;
 const slice=getSceneAtTime(project.scenes,time);if(!slice)return;
 let map=slotVideoDecoders.get(images);if(!map){map=new Map();slotVideoDecoders.set(images,map);}
 const d=getTransitionDuration(slice.scene),prev=project.scenes[slice.sceneIndex-1];
 const scenes:{scene:Scene;clipTime:number;motionTime:number}[]=[{scene:slice.scene,clipTime:slice.localTime,motionTime:d>0&&slice.localTime<d?incomingBridgeMotionTime(slice.localTime,d,!!prev):slice.localTime}];
 if(prev&&d>0&&slice.localTime<d)scenes.push({scene:prev,clipTime:prev.duration,motionTime:outgoingBridgeMotionTime(prev.duration,slice.localTime,d)});
 for(const {scene,clipTime,motionTime} of scenes)for(const el of scene.elements){
  if(el.mediaKind!=='video'||!el.imageUrl||!clipVisible(el,clipTime,scene.duration))continue;
  let v=map.get(el.id);if(!v){v=document.createElement('video');v.muted=true;v.preload='auto';map.set(el.id,v);await waitMedia(v,'loadeddata',()=>{v!.src=el.imageUrl!;},signal);}
  if(!Number.isFinite(v.duration)||!v.videoWidth||!v.videoHeight)throw Error('Video slot has invalid duration or dimensions');
  const local=clipMotionClock(clipWindow(el,scene.duration),motionTime).time-el.delay;
  const t=el.documentaryMedia?documentarySourceTime(el.documentaryMedia,local,v.duration):Math.max(0,Math.min(v.duration-.001,local));
  if(Math.abs(v.currentTime-t)>.0005)await waitMedia(v,'seeked',()=>{v!.currentTime=t;},signal);
 }
}

export function drawProjectFrame(ctx: CanvasRenderingContext2D, project: VideoProject, time: number, width: number, height: number, images: Map<string, HTMLImageElement>) {
  const slice = getSceneAtTime(project.scenes, time);
  if (!slice) return;
  const scene = slice.scene;
  const duration = getTransitionDuration(scene);
  // Scene layers are caption-free; the caption is one fixed overlay
  // drawn after the composite (preview parity — see
  // drawSceneCaptionOverlay). Baking it into bridge layers slid,
  // blurred, clipped and dipped it in export only, and ghosted the
  // outgoing caption under the incoming one.
  const draw = (target: CanvasRenderingContext2D, sc: Scene, local: number, motionLocal=local) => drawGraded(target,width,height,effectiveGrade(project.colorGrade,sc.colorGrade),graded=>drawSceneToCanvas(graded, cutScene(sc), local, width, height, false, images, false, project.captionStyle,motionLocal));
  const captionOverlay = () => { if (project.showCaptions) drawSceneCaptionOverlay(ctx, scene, slice.localTime, width, height, project.captionStyle, project.voiceover?.subtitleCues, time - slice.localTime); };
  if (duration <= 0 || slice.localTime >= duration) { draw(ctx, scene, slice.localTime); captionOverlay(); return; }
  const frames = computeBridgeTransitionFrames(scene.transition, slice.localTime / duration, scene.transitionSource==='smart'&&scene.transitionReason==='Documentary evidence surface reveal');
  const buffer = transitionBuffers.get(ctx) ?? document.createElement('canvas');
  transitionBuffers.set(ctx, buffer);
  if (buffer.width !== width) buffer.width = width;
  if (buffer.height !== height) buffer.height = height;
  const layer = (sc: Scene, local: number, motionLocal:number, f: typeof frames.incoming) => {
    const bc = buffer.getContext('2d'); if (!bc) throw new Error('Transition canvas unavailable');
    draw(bc, sc, local,motionLocal);
    if (f.featherRightPct && f.clipInsetRightPct>0) {
      // Match preview's CSS gradient in source-frame coordinates. Only the
      // opaque incoming surface edge blends, while its words stay legible.
      const edge=width*(1-f.clipInsetRightPct/100),start=Math.max(0,edge-width*f.featherRightPct/100);
      if(edge>start){bc.save();bc.globalCompositeOperation='destination-in';const mask=bc.createLinearGradient(start,0,edge,0);mask.addColorStop(0,'#000');mask.addColorStop(1,'transparent');bc.fillStyle=mask;bc.fillRect(0,0,width,height);bc.restore();}
    }
    ctx.save(); ctx.globalAlpha = f.opacity; ctx.translate(width * f.translateXPct / 100, height * f.translateYPct / 100);
    ctx.translate(width / 2, height / 2); ctx.scale(f.scale, f.scale); ctx.translate(-width / 2, -height / 2);
    if (f.clipInsetRightPct > 0) { ctx.beginPath(); ctx.rect(0, 0, width * (1 - f.clipInsetRightPct / 100), height); ctx.clip(); }
    if (f.blurPx > 0) ctx.filter = `blur(${f.blurPx}px)`;
    ctx.drawImage(buffer, 0, 0); ctx.restore();
  };
  const previous = project.scenes[slice.sceneIndex - 1];
  // Backdrop behind the moving bridge layers is the scene's own
  // background, full-bleed — never bare black (owner 2026-12-24:
  // frame may move, empty background behind it must not show).
  // A slide/zoom intro or a mid-bridge edge now reveals the
  // outgoing scene's own colour, matching preview's stage fill.
  // Dip-black alone keeps black: dipping through black is that
  // transition's intent, not an exposed empty stage.
  ctx.fillStyle = normalizeTransitionType(scene.transition) === 'dip-black' ? '#000' : (previous?.backgroundColor || scene.backgroundColor || '#14171F');
  ctx.fillRect(0, 0, width, height);
  if (previous) layer(previous,previous.duration,outgoingBridgeMotionTime(previous.duration,slice.localTime,duration),frames.outgoing);
  layer(scene,slice.localTime,incomingBridgeMotionTime(slice.localTime,duration,Boolean(previous)),frames.incoming);
  if (frames.blackOverlayOpacity > 0) { ctx.save(); ctx.globalAlpha = frames.blackOverlayOpacity; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height); ctx.restore(); }
  captionOverlay();
}

export async function exportCoverPng(
  project: VideoProject,
  aspectRatio: AspectRatio,
  resolution: '720p' | '1080p'
): Promise<Blob> {
  const { width, height } = getCanvasDimensions(aspectRatio, resolution);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const firstScene = project.scenes[0];
  const imageCache = await loadRenderImages(collectRenderImageUrls(firstScene?[firstScene]:[]));
  if (firstScene) {
    const localTime = Math.min(firstScene.duration * 0.6, 1.5);
    await prepareSlotVideoFrames(project,localTime,imageCache);
    // Caption-free graded scene, then the caption as one ungraded
    // overlay — same parity as preview and drawProjectFrame. Baking
    // it into the graded draw colour-shifted cover captions only.
    drawGraded(ctx,width,height,effectiveGrade(project.colorGrade,firstScene.colorGrade),graded=>drawSceneToCanvas(
      graded,
      firstScene,
      localTime,
      width,
      height,
      false,
      imageCache,
      false,
      project.captionStyle
    ));
    if (project.showCaptions) drawSceneCaptionOverlay(ctx, firstScene, localTime, width, height, project.captionStyle);
    releaseSlotVideos(imageCache);
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to generate cover image'));
    }, 'image/png');
  });
}

/**
 * Pre-warm the static caches (background rasters, settled layer rasters)
 * before an export starts, so the first settled frame of each scene does
 * not pay rasterization cost mid-recording — that spike is a dropped /
 * bunched frame in the realtime path and wasted time in the exact path.
 */
export function prewarmExportCaches(project: VideoProject, width: number, height: number, imageCache: Map<string, HTMLImageElement>): void {
  if (typeof document === 'undefined') return;
  // Fonts may have finished loading between separate exports. Never reuse
  // previous fallback-font widths, even when CSS font strings are equal.
  clearExportTextCaches();
  const scratch = document.createElement('canvas');
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext('2d');
  if (!ctx) return;
  for (const scene of project.scenes.slice(0, exportPrewarmCount(project.scenes.length,width,height))) {
    const settled = Math.min(Math.max(0, scene.duration - 0.01), Math.max(0.5, scene.duration * 0.6));
    try {
      drawSceneToCanvas(ctx, cutScene(scene), settled, width, height, false, imageCache, false, project.captionStyle);
    } catch { /* a scene that fails to pre-warm still draws (and errors) in the real pass */ }
  }
}

export async function renderProjectToWebM(
  project: VideoProject,
  options: {
    aspectRatio: AspectRatio;
    resolution: '720p' | '1080p';
    fps: 24 | 30 | 60;
    signal?: AbortSignal;
    onProgress: (percent: number) => void;
  }
): Promise<{ blob: Blob; mimeType: string; extension: string }> {
  if(projectHasVideoSlots(project))throw Error('Video slots require Frame-exact 60fps export.');
  const { width, height } = getCanvasDimensions(options.aspectRatio, options.resolution);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  if (options.signal?.aborted) throw new Error('Export cancelled');
  if (document.hidden) throw new Error('Keep the export tab visible during recording');
  const imageCache = await preloadImages(project,options.signal);
  if(options.signal?.aborted)throw Error('Export cancelled');
  const totalSec = getTotalDuration(project.scenes);
  if (totalSec <= 0) throw new Error('Project is empty');

  if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') throw new Error('Video recording is not supported in this browser');
  await requireLayerFonts(project);
  if (project.showCaptions && !project.captionStyle?.lyricMotion) await requireCaptionFont(project.captionStyle?.fontFamily);
  await document.fonts.ready;
  if(options.signal?.aborted)throw Error('Export cancelled');
  if(document.hidden)throw Error('Keep the export tab visible during recording');
  prewarmExportCaches(project, width, height, imageCache);
  const audio = await prepareExportAudio(project, totalSec,options.signal);
  let stream: MediaStream | undefined;
  const mimeCandidates = audio ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'] : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  let recorder: MediaRecorder | undefined;
  let timer = 0;
  let finalizeTimer = 0;
  let removeListeners = () => {};
  const chunks: BlobPart[] = [];
  try {
    // Owner 2026-12-24: rendering must be 60fps, no jitter.
    // Manual frame capture: every 1/60s frame is drawn and
    // pushed explicitly — captureStream(fps) + skipping frame
    // indices when a draw ran long dropped frames and made
    // the file stutter at variable fps.
    const fps=60; stream = canvas.captureStream(0);
    const videoTrack = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined;
    if (audio) audio.stream.getAudioTracks().forEach(track => stream!.addTrack(track));
    const mimeType = mimeCandidates.find(m => MediaRecorder.isTypeSupported(m));
    if (!mimeType) throw new Error('WebM recording is unavailable');
    const recording = new MediaRecorder(stream, {mimeType, videoBitsPerSecond: 8_000_000});
    recorder = recording;
    if (options.signal?.aborted) throw new Error('Export cancelled');
    const frame = (time: number) => drawProjectFrame(ctx, project, time, width, height, imageCache);
    frame(0);
    return await new Promise((resolve, reject) => {
      let settled = false;
      let completed = false;
      const fail = (error: unknown) => { if (settled) return; settled = true; reject(error); };
      const onAbort = () => fail(new Error('Export cancelled'));
      const onHidden = () => { if (document.hidden) fail(new Error('Keep the export tab visible during recording')); };
      options.signal?.addEventListener('abort', onAbort, {once:true});
      document.addEventListener('visibilitychange', onHidden);
      removeListeners = () => { options.signal?.removeEventListener('abort', onAbort); document.removeEventListener('visibilitychange', onHidden); };
      recording.ondataavailable = ev => { if (!settled && ev.data.size) chunks.push(ev.data); };
      recording.onerror = () => fail(new Error('Video recording failed'));
      recording.onstop = () => {
        if (settled) return;
        if (!completed) { fail(new Error('Recording stopped before the project finished')); return; }
        const blob = new Blob(chunks, {type: recording.mimeType});
        if (!blob.size) { fail(new Error('Recording produced no data')); return; }
        settled = true;
        options.onProgress(100); resolve({blob, mimeType: recording.mimeType, extension: 'webm'});
      };
      if (options.signal?.aborted) { onAbort(); return; }
      if (document.hidden) { onHidden(); return; }
      recording.start(250);
      const start = performance.now();
      audio?.start(); audio?.tick(0);
      let lastElapsed = 0;
      let lastFrame = -1;
      let lastWall = start;
      let lastProgress = start;
      const pushFrame = (index: number) => { frame(index / fps); videoTrack?.requestFrame(); lastFrame = index; lastProgress = performance.now(); };
      pushFrame(0);
      const totalFrames = Math.ceil(totalSec * fps);
      const step = () => {
        try {
          if (settled) return;
          const wall = performance.now();
          const elapsed = audio ? audio.time() : (wall - start) / 1000;
          if (options.signal?.aborted) throw new Error('Export cancelled');
          if (document.hidden) throw new Error('Keep the export tab visible during recording');
          // Stall = no frame pushed for a long stretch. Our own
          // catch-up work must never trip this: on a low-end
          // machine a heavy draw makes the catch-up loop itself
          // take >1.5s, and failing then punishes progress.
          if (wall - lastProgress > 6000 && lastFrame + 1 < totalFrames)
            throw new Error('Recording stalled. Retry at a lower resolution.');
          // The audio clock is the truth for elapsed: frames are
          // pushed by audio time, so a slow machine (or a headless
          // audio clock) stays in sync by construction. Failing
          // on wall-vs-audio drift only punishes low-end machines;
          // a truly frozen clock is caught by the stall check.
          lastWall = wall;
          // Catch up frame by frame — never skip an index — but
          // bounded per tick so one heavy scene cannot block the
          // tab (and the recorder) in a single spiral.
          const target = elapsed >= totalSec ? totalFrames - 1
            : Math.min(totalFrames - 1, Math.floor(elapsed * fps));
          const deadline = performance.now() + 24;
          while (lastFrame < target && performance.now() < deadline)
            pushFrame(lastFrame + 1);
          if (elapsed >= totalSec && lastFrame >= totalFrames - 1) {
            audio?.tick(totalSec); completed = true; options.onProgress(99); finalizeTimer=window.setTimeout(()=>fail(new Error('Video finalization timed out. Retry export.')),30000); recording.stop(); return;
          }
          if (elapsed > lastElapsed) { audio?.tick(Math.min(elapsed, totalSec)); lastElapsed = elapsed; }
          options.onProgress(Math.min(99, Math.floor(Math.min(elapsed, totalSec) / totalSec * 100)));
          timer = window.requestAnimationFrame(step);
        } catch (error) { fail(error); }
      };
      timer = window.requestAnimationFrame(step);
    });
  } finally {
    removeListeners();
    window.cancelAnimationFrame(timer);
    window.clearTimeout(finalizeTimer);
    try {if (recorder && recorder.state !== 'inactive') recorder.stop();}catch{/* preserve original failure */}
    stream?.getTracks().forEach(track => track.stop());
    await audio?.close();
  }
}
