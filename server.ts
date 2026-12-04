import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const VALID_SMART_LAYOUT_IDS = [
  'media-hero-showcase',
  'media-split-story',
  'editorial-split-right',
  'editorial-split-left',
  'kinetic-spotlight',
  'cadence-process-flow',
  'metric-wave-deck',
  'contrast-comparison',
  'checklist-breakdown',
  'browser-showcase',
  'device-reel-focus',
  'donut-spotlight',
  'quote-chat-card',
  'finale-callout-banner',
];

const VALID_PATTERN_KINDS = [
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

const VALID_GRAPHIC_SHAPES = [
  'arrow-right',
  'arrow-curved',
  'arrow-double',
  'arrow-zigzag',
  'arrow-loop',
  'speech-bubble',
  'thought-bubble',
  'starburst',
  'shield-crest',
  'hexagon',
  'octagon',
  'diamond',
  'ribbon-banner',
  'seal-check',
  'warning-tri',
  'spark-cluster',
  'corner-frame',
  'underline-swoosh',
  'squiggle-wave',
  'target-reticle',
  'play-tri',
  'map-pin',
  'bookmark-tag',
  'bracket-pair',
  'pill-capsule',
  'dotted-arc',
  'step-chevron',
  'crown-badge',
  'lightning-flash',
  'infinity-loop',
];

const CURATED_LUCIDE_ICONS = [
  'Sparkles',
  'Rocket',
  'Zap',
  'ShieldCheck',
  'TrendingUp',
  'BarChart3',
  'Cpu',
  'Globe',
  'Leaf',
  'Mountain',
  'Factory',
  'Car',
  'Smartphone',
  'Laptop',
  'Wallet',
  'DollarSign',
  'Users',
  'Heart',
  'HeartPulse',
  'Brain',
  'Lightbulb',
  'Target',
  'Award',
  'CheckCircle2',
  'AlertTriangle',
  'HelpCircle',
  'Clock',
  'Timer',
  'Camera',
  'Video',
  'Clapperboard',
  'Music',
  'AudioWaveform',
  'Mic',
  'Lock',
  'Cloud',
  'Database',
  'Layers',
  'Workflow',
  'Compass',
  'Flame',
  'Palette',
  'Package',
  'ShoppingBag',
  'Sun',
  'Wind',
  'Droplets',
  'Building2',
  'Briefcase',
  'GraduationCap',
  'BookOpen',
  'MessageSquare',
  'Send',
  'Eye',
  'Star',
  'ThumbsUp',
];

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
]);

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? 'Smart Auto-Director request failed.');
  let cleanMessage = raw;
  let embeddedCode: number | null = null;

  try {
    const parsed = JSON.parse(raw) as { error?: { code?: number; message?: string } };
    if (parsed?.error?.message) {
      cleanMessage = parsed.error.message;
      if (typeof parsed.error.code === 'number') embeddedCode = parsed.error.code;
    }
  } catch {
    // Raw message is plain text
  }

  const status =
    embeddedCode === 403 || /\b(403|PERMISSION_DENIED)\b/i.test(raw)
      ? 403
      : embeddedCode === 429 || /\b(429|RESOURCE_EXHAUSTED)\b/i.test(raw)
      ? 429
      : embeddedCode === 503 || /\b(503|UNAVAILABLE)\b/i.test(raw)
      ? 503
      : embeddedCode === 400 || /\b(400|INVALID_ARGUMENT|API_KEY_INVALID)\b/i.test(raw)
      ? 400
      : 500;

  return { status, message: cleanMessage };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`504 TIMEOUT: ${label} exceeded ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);
    promise.then(
      (val) => {
        if (timer) clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = /\b(429|500|502|503|504|UNAVAILABLE|RESOURCE_EXHAUSTED|TIMEOUT)\b/i.test(msg);
      if (!isTransient || attempt === maxAttempts) break;
      await new Promise((r) => setTimeout(r, attempt * 600));
    }
  }
  throw lastErr;
}

async function generateWithModelFallback<T>(
  models: string[],
  runner: (model: string) => Promise<T>,
  perModelTimeoutMs = 20000
): Promise<{ result: T; modelUsed: string }> {
  let lastErr: unknown;
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const isLast = i === models.length - 1;
    try {
      const result = await withRetry(
        () => withTimeout(runner(model), perModelTimeoutMs, model),
        isLast ? 2 : 1
      );
      return { result, modelUsed: model };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const canFallback =
        /\b(404|NOT_FOUND|429|RESOURCE_EXHAUSTED|500|502|503|504|UNAVAILABLE|TIMEOUT)\b/i.test(msg);
      if (!canFallback || isLast) {
        throw err;
      }
    }
  }
  throw lastErr;
}

interface DirectRequestSegment {
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  cutReason: string;
  avgEnergy: number;
  peakEnergy: number;
  beatCount: number;
}

interface DirectRequestMedia {
  id: string;
  name: string;
  mimeType: string;
  thumbnailBase64: string;
  userNote?: string;
}

const DIRECTOR_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    creativeSummary: {
      type: Type.STRING,
      description: 'One concise sentence summarizing the visual direction chosen for this voiceover.',
    },
    mediaSummaries: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          mediaId: { type: Type.STRING },
          visualSummary: { type: Type.STRING },
        },
        required: ['mediaId', 'visualSummary'],
      },
    },
    scenes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          sceneIndex: { type: Type.INTEGER },
          caption: {
            type: Type.STRING,
            description: 'Exact spoken words from the transcript belonging to this scene time window.',
          },
          headline: {
            type: Type.STRING,
            description: 'Short, punchy 2-6 word on-screen headline capturing the core idea of this scene.',
          },
          subcopy: {
            type: Type.STRING,
            description: 'Concise supporting line (max 12 words) reinforcing the headline.',
          },
          visualSource: {
            type: Type.STRING,
            enum: ['uploaded-media', 'built-in-graphics'],
          },
          matchedMediaId: {
            type: Type.STRING,
            nullable: true,
            description: 'Exact mediaId from uploaded media when visualSource is uploaded-media, otherwise null.',
          },
          mediaMatchReason: {
            type: Type.STRING,
            description: 'Short explanation of why the uploaded image or built-in graphic fits what is being said.',
          },
          layoutId: {
            type: Type.STRING,
            enum: VALID_SMART_LAYOUT_IDS,
          },
          lucideIconName: {
            type: Type.STRING,
            enum: CURATED_LUCIDE_ICONS,
          },
          graphicShapeKind: {
            type: Type.STRING,
            enum: VALID_GRAPHIC_SHAPES,
          },
          patternKind: {
            type: Type.STRING,
            enum: VALID_PATTERN_KINDS,
          },
          accentColor: {
            type: Type.STRING,
            description: 'Six-digit hex accent color like #FF5722, #10B981, #38BDF8, #F59E0B, or #A78BFA.',
          },
          transition: {
            type: Type.STRING,
            enum: ['dissolve', 'slide', 'zoom', 'wipe', 'slide-up', 'blur-dissolve', 'dip-black', 'cut'],
          },
          easing: {
            type: Type.STRING,
            enum: ['ease-out', 'ease-in', 'ease-in-out', 'elastic', 'bounce', 'spring', 'linear'],
          },
          calloutTag: { type: Type.STRING },
          metricValue: { type: Type.STRING },
          metricLabel: { type: Type.STRING },
          beforeText: { type: Type.STRING },
          afterText: { type: Type.STRING },
          listItems: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          chartValues: {
            type: Type.ARRAY,
            items: { type: Type.NUMBER },
          },
          chartLabels: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          highlightedWords: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '1 to 3 power words from this scene caption to emphasize in the animated subtitles.',
          },
        },
        required: [
          'sceneIndex',
          'caption',
          'headline',
          'subcopy',
          'visualSource',
          'mediaMatchReason',
          'layoutId',
          'lucideIconName',
          'graphicShapeKind',
          'patternKind',
          'accentColor',
          'transition',
          'easing',
        ],
      },
    },
  },
  required: ['creativeSummary', 'mediaSummaries', 'scenes'],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '30mb' }));

  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (
      err &&
      typeof err === 'object' &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      res.status(413).json({
        error: 'Request payload was too large. Try re-running Smart Auto-Director so audio chunks automatically.',
      });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(getGeminiClient()),
    });
  });

  /**
   * Transcribes a single compact audio chunk (~1–2 MB downsampled mono WAV)
   * so voiceovers of ANY length (1 minute, 30 minutes, 2+ hours) never hit HTTP 413.
   */
  app.post('/api/pulsecut/transcribe-chunk', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI Auto-Director.',
      });
      return;
    }

    try {
      const body = req.body as {
        audioBase64?: unknown;
        audioMimeType?: unknown;
        chunkIndex?: unknown;
        totalChunks?: unknown;
      };

      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      if (audioBase64.length < 32) {
        res.status(400).json({ error: 'Audio chunk is empty or invalid.' });
        return;
      }
      if (audioBase64.length > 10_000_000) {
        res.status(413).json({ error: 'Single audio chunk exceeded 7.5 MB limit.' });
        return;
      }

      const rawMime =
        typeof body.audioMimeType === 'string'
          ? body.audioMimeType.toLowerCase().split(';')[0].trim()
          : 'audio/wav';
      const safeMime = ALLOWED_AUDIO_MIMES.has(rawMime) ? rawMime : 'audio/wav';
      const chunkIndex = Math.max(0, Math.round(Number(body.chunkIndex) || 0));

      const { result: transcribeResp, modelUsed } = await generateWithModelFallback(
        ['gemini-3.5-transcribe', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
        (model) =>
          ai.models.generateContent({
            model,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: safeMime,
                    data: audioBase64,
                  },
                },
                {
                  text: 'Transcribe this voiceover audio chunk verbatim with accurate punctuation and natural sentence boundaries. Output ONLY the spoken transcript text with no commentary or timestamps. If there is only silence or music with no intelligible speech, output an empty string.',
                },
              ],
            },
          }),
        25000
      );

      res.json({
        chunkIndex,
        transcript: (transcribeResp.text ?? '').trim(),
        modelUsed,
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/pulsecut/direct', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI Auto-Director.',
      });
      return;
    }

    try {
      const body = req.body as {
        audioBase64?: unknown;
        audioMimeType?: unknown;
        audioName?: unknown;
        durationSec?: unknown;
        visualStyle?: unknown;
        existingTranscript?: unknown;
        segments?: unknown;
        uploadedMedia?: unknown;
        batchIndex?: unknown;
        totalBatches?: unknown;
        previousLayoutId?: unknown;
        previousTransition?: unknown;
      };

      const rawSegments = Array.isArray(body.segments) ? body.segments : [];
      if (rawSegments.length === 0 || rawSegments.length > 24) {
        res.status(400).json({ error: 'Invalid segments batch (must contain 1 to 24 scenes per batch).' });
        return;
      }

      const batchIndex = Math.max(0, Math.round(Number(body.batchIndex) || 0));
      const totalBatches = Math.max(1, Math.round(Number(body.totalBatches) || 1));
      const previousLayoutId =
        typeof body.previousLayoutId === 'string' ? body.previousLayoutId.slice(0, 40) : '';
      const previousTransition =
        typeof body.previousTransition === 'string' ? body.previousTransition.slice(0, 24) : '';

      const segments: DirectRequestSegment[] = rawSegments.map((s, i) => {
        const rec = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
        return {
          index: i,
          startSec: Number(rec.startSec) || 0,
          endSec: Number(rec.endSec) || 2,
          durationSec: Math.max(0.5, Number(rec.durationSec) || 2),
          cutReason: typeof rec.cutReason === 'string' ? rec.cutReason.slice(0, 24) : 'pause',
          avgEnergy: Math.max(0, Math.min(1, Number(rec.avgEnergy) || 0.5)),
          peakEnergy: Math.max(0, Math.min(1, Number(rec.peakEnergy) || 0.7)),
          beatCount: Math.max(0, Math.min(40, Math.round(Number(rec.beatCount) || 2))),
        };
      });

      const durationSec = Math.max(1, Number(body.durationSec) || 10);
      const audioName =
        typeof body.audioName === 'string' ? body.audioName.trim().slice(0, 120) : 'Voiceover';
      const visualStyle =
        typeof body.visualStyle === 'string' ? body.visualStyle.slice(0, 24) : 'editorial';

      // Validate uploaded media thumbnails
      const rawMedia = Array.isArray(body.uploadedMedia) ? body.uploadedMedia.slice(0, 12) : [];
      const uploadedMedia: DirectRequestMedia[] = [];
      for (const m of rawMedia) {
        if (!m || typeof m !== 'object') continue;
        const rec = m as Record<string, unknown>;
        const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 64) : '';
        const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 100) : 'Uploaded Media';
        const mimeType = typeof rec.mimeType === 'string' ? rec.mimeType.toLowerCase().trim() : '';
        const b64 = typeof rec.thumbnailBase64 === 'string' ? rec.thumbnailBase64.trim() : '';
        const userNote = typeof rec.userNote === 'string' ? rec.userNote.trim().slice(0, 160) : '';
        if (!id || !ALLOWED_IMAGE_MIMES.has(mimeType) || !b64 || b64.length > 500_000) {
          continue;
        }
        uploadedMedia.push({
          id,
          name,
          mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
          thumbnailBase64: b64,
          userNote: userNote || undefined,
        });
      }

      // Stage 1: Real Speech Transcription via gemini-3.5-transcribe when audio bytes are supplied
      let transcript =
        typeof body.existingTranscript === 'string' ? body.existingTranscript.trim().slice(0, 32000) : '';
      let transcribeModelUsed: string | null = null;

      if (
        !transcript &&
        typeof body.audioBase64 === 'string' &&
        body.audioBase64.trim().length > 32
      ) {
        const rawMime =
          typeof body.audioMimeType === 'string'
            ? body.audioMimeType.toLowerCase().split(';')[0].trim()
            : 'audio/mp3';
        const safeMime = ALLOWED_AUDIO_MIMES.has(rawMime) ? rawMime : 'audio/mp3';
        if (body.audioBase64.length > 22_000_000) {
          res.status(413).json({ error: 'Voiceover audio exceeds maximum 16MB analysis limit.' });
          return;
        }

        const { result: transcribeResp, modelUsed } = await generateWithModelFallback(
          ['gemini-3.5-transcribe', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
          (model) =>
            ai.models.generateContent({
              model,
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType: safeMime,
                      data: body.audioBase64 as string,
                    },
                  },
                  {
                    text: 'Transcribe this voiceover audio verbatim with accurate punctuation and natural sentence boundaries. Output only the spoken transcript text. If there is no intelligible speech, reply with an empty string.',
                  },
                ],
              },
            })
        );

        transcript = (transcribeResp.text ?? '').trim();
        transcribeModelUsed = modelUsed;
      }

      if (!transcript) {
        res.status(400).json({
          error:
            'Could not extract spoken words from this audio. Ensure the voiceover contains clear speech or paste a script.',
        });
        return;
      }

      // Stage 2: Multimodal Visual Media Matching + Semantic Scene & Layer Direction via gemini-4-hydrogen
      const mediaInventoryText =
        uploadedMedia.length > 0
          ? uploadedMedia
              .map(
                (m, i) =>
                  `- Media #${i + 1}: mediaId="${m.id}", filename="${m.name}"${
                    m.userNote ? `, creatorNote="${m.userNote}"` : ''
                  }`
              )
              .join('\n')
          : 'None uploaded (use best-fitting built-in motion graphics, icons, data blocks, mockups, and procedural visuals for every scene).';

      const segmentTimingTable = segments
        .map(
          (s) =>
            `Scene ${s.index}: ${s.startSec.toFixed(2)}s -> ${s.endSec.toFixed(2)}s (${s.durationSec.toFixed(2)}s, cut=${s.cutReason}, peakEnergy=${Math.round(s.peakEnergy * 100)}%, beats=${s.beatCount})`
        )
        .join('\n');

      const directorPrompt = [
        `You are an elite motion-graphics creative director building an explainer video from a real voiceover.`,
        ``,
        `VOICEOVER TITLE: "${audioName}"`,
        `TOTAL DURATION: ${durationSec.toFixed(2)}s`,
        `PREFERRED VISUAL MOOD: ${visualStyle}`,
        ``,
        `VERBATIM SPOKEN TRANSCRIPT:`,
        `"""`,
        transcript,
        `"""`,
        ``,
        `ACOUSTIC SCENE TIME WINDOWS (you MUST produce exactly ${segments.length} scenes with sceneIndex 0..${segments.length - 1}):`,
        segmentTimingTable,
        ``,
        `USER UPLOADED MEDIA INVENTORY (attached visually below in order):`,
        mediaInventoryText,
        ``,
        `CREATIVE DIRECTION RULES (CRITICAL):`,
        `1. CAPTION ALIGNMENT: Distribute the verbatim transcript accurately across scenes 0..${segments.length - 1} proportional to each scene's duration and energy so every word of the voiceover is covered in chronological order with natural phrasing.`,
        `2. CHECK UPLOADED MEDIA FIRST: Visually inspect every attached uploaded image. For each scene, decide if one of the uploaded images genuinely illustrates what the speaker is talking about in that scene's caption. If YES, set visualSource="uploaded-media", matchedMediaId="<exact mediaId>", layoutId="media-hero-showcase" or "media-split-story", and explain the match in mediaMatchReason. Do NOT force an unrelated uploaded image onto a scene where it does not match!`,
        `3. BUILT-IN GRAPHICS WHEN NO MEDIA MATCHES: Whenever no uploaded image fits what is being said, set visualSource="built-in-graphics", matchedMediaId=null, and choose the MOST expressive built-in layout for that spoken sentence:`,
        `   - Numbers, growth, speed, percentages -> "metric-wave-deck" or "donut-spotlight" (populate metricValue, metricLabel, chartValues, chartLabels!)`,
        `   - Contrasting old vs new / problem vs solution / greenwashing vs reality -> "contrast-comparison" (populate beforeText & afterText!)`,
        `   - Lists, 3 examples, multi-step processes ("clean energy, clean tech, clean transport") -> "cadence-process-flow" or "checklist-breakdown" (populate 3 concise listItems extracted directly from the caption!)`,
        `   - Websites, dashboards, software, platforms -> "browser-showcase"`,
        `   - Mobile apps, phones, social reels -> "device-reel-focus"`,
        `   - Dramatic single words or short punchlines ("Clean.", "Stop.") -> "kinetic-spotlight"`,
        `   - Quotes, testimonials, narrator questions -> "quote-chat-card"`,
        `   - Narrative storytelling -> "editorial-split-right" or "editorial-split-left"`,
        `   - Final question or CTA -> "finale-callout-banner"`,
        `4. VARIETY: Never pick the exact same layoutId or transition for two consecutive scenes.${
          previousLayoutId
            ? ` Also do NOT start sceneIndex 0 with layoutId="${previousLayoutId}"${
                previousTransition ? ` or transition="${previousTransition}"` : ''
              } (used by the preceding batch).`
            : ''
        }${
          totalBatches > 1
            ? ` (This is batch ${batchIndex + 1} of ${totalBatches} of a longer video; maintain cohesive visual polish throughout.)`
            : ''
        } Pick the most semantically accurate lucideIconName, patternKind, graphicShapeKind, and accentColor for what is being said in each scene.`,
        `5. HIGHLIGHTED WORDS: Include 1-3 impactful words from each scene's caption in highlightedWords.`,
      ].join('\n');

      const multimodalParts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [];

      // Attach every uploaded image so Gemini sees the actual pixels!
      for (const m of uploadedMedia) {
        multimodalParts.push({
          text: `[UPLOADED MEDIA IMAGE — mediaId: "${m.id}", filename: "${m.name}"${
            m.userNote ? `, note: "${m.userNote}"` : ''
          }]`,
        });
        multimodalParts.push({
          inlineData: {
            mimeType: m.mimeType,
            data: m.thumbnailBase64,
          },
        });
      }
      multimodalParts.push({ text: directorPrompt });

      const { result: directorResp, modelUsed: directorModelUsed } =
        await generateWithModelFallback(['gemini-4-hydrogen', 'gemini-3.1-flash-lite'], (model) =>
          ai.models.generateContent({
            model,
            contents: { parts: multimodalParts },
            config: {
              systemInstruction:
                'You are a world-class motion graphics director and video editor. Always return crisp, accurate JSON matching the exact schema.',
              responseMimeType: 'application/json',
              responseSchema: DIRECTOR_RESPONSE_SCHEMA,
              ...(model === 'gemini-4-hydrogen'
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
            },
          })
        );

      const rawJsonText = (directorResp.text ?? '').trim();
      if (!rawJsonText) {
        res.status(502).json({ error: 'AI Director returned an empty response. Please try again.' });
        return;
      }

      let parsed: {
        creativeSummary?: string;
        mediaSummaries?: Array<{ mediaId: string; visualSummary: string }>;
        scenes?: unknown[];
      };
      try {
        parsed = JSON.parse(rawJsonText);
      } catch {
        res.status(502).json({
          error: 'AI Director returned malformed JSON. Please retry Smart Auto-Direct.',
        });
        return;
      }

      res.json({
        transcript,
        creativeSummary:
          typeof parsed.creativeSummary === 'string'
            ? parsed.creativeSummary
            : 'Scenes directed semantically from spoken voiceover captions.',
        mediaSummaries: Array.isArray(parsed.mediaSummaries) ? parsed.mediaSummaries : [],
        scenes: Array.isArray(parsed.scenes) ? parsed.scenes : [],
        models: {
          transcribe: transcribeModelUsed,
          director: directorModelUsed,
        },
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KinoCraft full-stack server running at http://localhost:${PORT}`);
  });
}

void startServer();
