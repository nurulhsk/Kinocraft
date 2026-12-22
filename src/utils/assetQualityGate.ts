/**
 * Asset Vault quality gate — pure, deterministic asset-quality intelligence.
 *
 * No I/O, no fetching, no mutation, no removal: callers supply metadata they
 * already have (dimensions, size, hashes, tags, an optional sharpness proxy)
 * and get back an audit, duplicate pairs, tag suggestions, a library health
 * report, and an accept / warn / reject import decision with reasons.
 * Nothing here touches stored assets; a "reject" is advice to the caller.
 */

export type AssetKind = 'image' | 'video' | 'audio' | 'vector' | 'other';
export type IssueSeverity = 'info' | 'warn' | 'reject';
export type ImportDecision = 'accept' | 'warn' | 'reject';
export type QualityGrade = 'A' | 'B' | 'C' | 'D' | 'F';

export interface GateAsset {
  id: string;
  /** File or display name, with or without extension. */
  name: string;
  kind?: AssetKind;
  /** Extension or format name, e.g. "png", ".JPG", "mp4". Inferred from name when absent. */
  format?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  fileSizeBytes?: number;
  /** Exact content hash (any algorithm); compared case-insensitively. */
  contentHash?: string;
  /** Perceptual hash as hex; compared by Hamming distance. */
  perceptualHash?: string;
  tags?: readonly string[];
  caption?: string;
  /** Sharpness proxy in [0, 1], 1 = tack sharp. Only judged when supplied. */
  sharpness?: number;
  /** Blur proxy in [0, 1], 1 = fully blurred. Only judged when supplied. */
  blur?: number;
}

export interface GateOptions {
  /** Target frame the asset must fill (cover-crop). Default 1920x1080. */
  frameWidth?: number;
  frameHeight?: number;
  /** Cover-scale above this warns (asset must be upscaled). Default 1. */
  upscaleWarn?: number;
  /** Cover-scale above this rejects. Default 2.5. */
  upscaleReject?: number;
  /** Fraction of the asset lost to cover-crop above this warns. Default 0.25. */
  cropLossWarn?: number;
  /** Fraction lost above this rejects. Default 0.65. */
  cropLossReject?: number;
  /** Low-end file-size budgets; per-kind defaults apply when unset. */
  sizeWarnBytes?: number;
  sizeRejectBytes?: number;
  /** Sharpness below this warns. Default 0.35. Blur above 1-this warns too. */
  sharpnessWarnBelow?: number;
  /** Extra formats to treat as supported (lowercase, no dot). */
  supportedFormats?: readonly string[];
  /** Near-duplicate name similarity threshold in [0, 1]. Default 0.85. */
  nearNameSimilarity?: number;
  /** Perceptual-hash Hamming distance at/below this = near-duplicate. Default 6. */
  perceptualHashMaxDistance?: number;
}

export interface QualityIssue {
  code: string;
  severity: IssueSeverity;
  message: string;
  /** The measured value behind the issue, when numeric. */
  metric?: number;
}

export interface AssetAudit {
  assetId: string;
  kind: AssetKind;
  format: string | null;
  formatSupported: boolean | null; // null = unknown format, cannot judge
  score: number; // 0..100
  grade: QualityGrade;
  issues: QualityIssue[];
  metrics: {
    megapixels: number | null;
    /** Scale needed to cover the frame; >1 means upscaling. Null without dimensions. */
    coverScale: number | null;
    /** Fraction of the asset cropped away by a cover-fit to the frame, 0..1. */
    cropLoss: number | null;
    aspectRatio: number | null;
    sizeClass: 'ok' | 'large' | 'oversized' | 'unknown';
    sharpnessClass: 'sharp' | 'soft' | 'blurry' | 'unknown';
  };
}

export interface DuplicatePair {
  aId: string;
  bId: string;
  kind: 'exact' | 'near';
  /** 0..1; 1 for exact-hash matches. */
  similarity: number;
  reasons: string[];
}

export interface DuplicateReport {
  pairs: DuplicatePair[];
  /** Connected groups of asset ids (size >= 2), sorted deterministically. */
  groups: string[][];
}

export interface TagSuggestion {
  tag: string;
  source: 'filename' | 'caption';
  confidence: number; // 0..1
  matched: string; // the keyword/token that produced it
}

export interface LibraryHealth {
  total: number;
  score: number; // 0..100
  grade: QualityGrade;
  counts: {
    missingTags: number;
    oversized: number;
    large: number;
    duplicateAssets: number;
    exactDuplicateAssets: number;
    unsupportedFormat: number;
    lowResolution: number;
    blurry: number;
    missingDimensions: number;
  };
  issuesByCode: Record<string, number>;
  duplicates: DuplicateReport;
  /** Only assets with at least one warn/reject issue. */
  flagged: { id: string; codes: string[] }[];
  recommendations: string[];
}

export interface ImportVerdict {
  decision: ImportDecision;
  reasons: string[];
  audit: AssetAudit;
  duplicates: DuplicatePair[];
  suggestedTags: TagSuggestion[];
}

// ---------------------------------------------------------------------------
// Format knowledge (browser-decodable first; known-but-unusable = reject)
// ---------------------------------------------------------------------------

const SUPPORTED: Record<AssetKind, ReadonlySet<string>> = {
  image: new Set(['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'svg']),
  video: new Set(['mp4', 'webm', 'm4v']),
  audio: new Set(['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'webm']),
  vector: new Set(['svg']),
  other: new Set(),
};
/** Decodable in some browsers / with partial support: warn, don't reject. */
const PARTIAL = new Set(['mov', 'mkv', 'bmp', 'ico', 'opus', 'aiff', 'wma']);
/** Known formats a browser editor cannot use directly: reject with a hint. */
const UNSUPPORTED = new Set([
  'heic', 'heif', 'tiff', 'tif', 'psd', 'ai', 'eps', 'raw', 'cr2', 'nef',
  'avi', 'wmv', 'flv', '3gp', 'zip', 'rar', 'pdf', 'docx', 'pptx',
]);
const KIND_BY_FORMAT: Record<string, AssetKind> = {};
for (const [kind, formats] of Object.entries(SUPPORTED) as [AssetKind, ReadonlySet<string>][]) {
  for (const f of formats) if (!(f in KIND_BY_FORMAT)) KIND_BY_FORMAT[f] = kind;
}
Object.assign(KIND_BY_FORMAT, {
  svg: 'vector', heic: 'image', heif: 'image', tiff: 'image', tif: 'image',
  bmp: 'image', psd: 'image', mov: 'video', mkv: 'video', avi: 'video', wmv: 'video',
});

/** Low-end friendly budgets (warn, reject) in bytes, per kind. */
const SIZE_BUDGET: Record<AssetKind, [number, number]> = {
  image: [8 * 1024 ** 2, 25 * 1024 ** 2],
  vector: [2 * 1024 ** 2, 10 * 1024 ** 2],
  audio: [20 * 1024 ** 2, 50 * 1024 ** 2], // reject matches the Vault audio limit
  video: [100 * 1024 ** 2, 500 * 1024 ** 2],
  other: [25 * 1024 ** 2, 100 * 1024 ** 2],
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const round3 = (v: number) => Math.round(v * 1000) / 1000;
const gradeOf = (score: number): QualityGrade =>
  score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';
const mb = (bytes: number) => `${(bytes / 1024 ** 2).toFixed(1)} MB`;

export function assetFormat(asset: Pick<GateAsset, 'name' | 'format' | 'mimeType'>): string | null {
  const raw = asset.format?.trim().toLowerCase().replace(/^\./, '');
  if (raw) return raw.includes('/') ? raw.split('/')[1] ?? null : raw;
  const mime = asset.mimeType?.trim().toLowerCase();
  if (mime?.includes('/')) return mime.split('/')[1]?.split(';')[0] ?? null;
  const m = /\.([a-z0-9]{2,5})$/i.exec(asset.name.trim());
  return m ? m[1].toLowerCase() : null;
}

export function assetKind(asset: GateAsset): AssetKind {
  if (asset.kind) return asset.kind;
  const format = assetFormat(asset);
  if (format && KIND_BY_FORMAT[format]) return KIND_BY_FORMAT[format];
  const mime = asset.mimeType?.toLowerCase() ?? '';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return 'other';
}

// ---------------------------------------------------------------------------
// Quality audit
// ---------------------------------------------------------------------------

export function auditAsset(asset: GateAsset, options: GateOptions = {}): AssetAudit {
  const frameW = options.frameWidth ?? 1920;
  const frameH = options.frameHeight ?? 1080;
  const kind = assetKind(asset);
  const format = assetFormat(asset);
  const issues: QualityIssue[] = [];
  const add = (code: string, severity: IssueSeverity, message: string, metric?: number) =>
    issues.push(metric === undefined ? { code, severity, message } : { code, severity, message, metric });

  // Format support
  let formatSupported: boolean | null = null;
  const extra = new Set((options.supportedFormats ?? []).map((f) => f.toLowerCase().replace(/^\./, '')));
  if (!format) {
    add('unknown-format', 'warn', 'No file format could be determined from the name or metadata.');
  } else if (SUPPORTED[kind].has(format) || extra.has(format)) {
    formatSupported = true;
  } else if (PARTIAL.has(format)) {
    formatSupported = false;
    add('partial-format-support', 'warn', `.${format} decodes in only some browsers; converting to a supported format is safer.`);
  } else if (UNSUPPORTED.has(format)) {
    formatSupported = false;
    add('unsupported-format', 'reject', `.${format} cannot be used directly in the browser editor; convert it first (e.g. to PNG/WebP or MP4).`);
  } else {
    add('unknown-format', 'warn', `.${format} is not a recognised asset format; support cannot be verified.`);
  }

  // Resolution vs frame + aspect-mismatch crop loss (visual kinds only)
  const visual = kind === 'image' || kind === 'video' || kind === 'vector';
  const { width: w, height: h } = asset;
  let coverScale: number | null = null;
  let cropLoss: number | null = null;
  let aspectRatio: number | null = null;
  let megapixels: number | null = null;
  if (visual) {
    if (w === undefined || h === undefined) {
      add('missing-dimensions', 'warn', 'Dimensions are unknown, so resolution against the frame cannot be verified.');
    } else if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      add('invalid-dimensions', 'reject', `Dimensions ${w}x${h} are not usable.`);
    } else {
      aspectRatio = round3(w / h);
      megapixels = round3((w * h) / 1e6);
      coverScale = round3(Math.max(frameW / w, frameH / h));
      const assetAr = w / h;
      const frameAr = frameW / frameH;
      cropLoss = round3(1 - Math.min(assetAr, frameAr) / Math.max(assetAr, frameAr));
      const upscaleWarn = options.upscaleWarn ?? 1;
      const upscaleReject = options.upscaleReject ?? 2.5;
      if (coverScale > upscaleReject) {
        add('resolution-too-low', 'reject',
          `${w}x${h} must be upscaled ${coverScale}x to cover a ${frameW}x${frameH} frame; it will look visibly soft.`, coverScale);
      } else if (coverScale > upscaleWarn) {
        add('low-resolution', 'warn',
          `${w}x${h} must be upscaled ${coverScale}x to cover a ${frameW}x${frameH} frame.`, coverScale);
      }
      const cropWarn = options.cropLossWarn ?? 0.25;
      const cropReject = options.cropLossReject ?? 0.65;
      if (cropLoss > cropReject) {
        add('aspect-mismatch', 'reject',
          `Cover-fitting to ${frameW}x${frameH} crops away ${Math.round(cropLoss * 100)}% of this asset; most of it would be lost.`, cropLoss);
      } else if (cropLoss > cropWarn) {
        add('aspect-mismatch', 'warn',
          `Cover-fitting to ${frameW}x${frameH} crops away ${Math.round(cropLoss * 100)}% of this asset.`, cropLoss);
      }
    }
  }

  // File-size budget (low-end machines)
  const [warnBytes, rejectBytes] = [
    options.sizeWarnBytes ?? SIZE_BUDGET[kind][0],
    options.sizeRejectBytes ?? SIZE_BUDGET[kind][1],
  ];
  let sizeClass: AssetAudit['metrics']['sizeClass'] = 'unknown';
  if (asset.fileSizeBytes === undefined) {
    add('unknown-size', 'info', 'File size is unknown, so the low-end size budget cannot be checked.');
  } else if (!Number.isFinite(asset.fileSizeBytes) || asset.fileSizeBytes <= 0) {
    sizeClass = 'oversized';
    add('empty-file', 'reject', 'File size is zero or invalid; the asset appears empty or corrupt.');
  } else if (asset.fileSizeBytes > rejectBytes) {
    sizeClass = 'oversized';
    add('oversized', 'reject',
      `${mb(asset.fileSizeBytes)} exceeds the ${mb(rejectBytes)} ${kind} budget for smooth low-end editing; compress or downscale it.`,
      asset.fileSizeBytes);
  } else if (asset.fileSizeBytes > warnBytes) {
    sizeClass = 'large';
    add('large-file', 'warn',
      `${mb(asset.fileSizeBytes)} is above the ${mb(warnBytes)} ${kind} comfort budget for low-end machines.`,
      asset.fileSizeBytes);
  } else {
    sizeClass = 'ok';
  }

  // Blur / sharpness proxy, only when the caller measured one. Never a
  // reject on its own: softness can be an intentional look.
  let sharpnessClass: AssetAudit['metrics']['sharpnessClass'] = 'unknown';
  const sharpness = asset.sharpness !== undefined && Number.isFinite(asset.sharpness)
    ? clamp01(asset.sharpness)
    : asset.blur !== undefined && Number.isFinite(asset.blur)
      ? 1 - clamp01(asset.blur)
      : null;
  if (sharpness !== null) {
    const warnBelow = options.sharpnessWarnBelow ?? 0.35;
    if (sharpness < warnBelow / 2) {
      sharpnessClass = 'blurry';
      add('blurry', 'warn', `Sharpness proxy ${round3(sharpness)} is very low; the asset looks blurred or out of focus.`, round3(sharpness));
    } else if (sharpness < warnBelow) {
      sharpnessClass = 'soft';
      add('soft-focus', 'warn', `Sharpness proxy ${round3(sharpness)} is low; the asset may look soft at full frame.`, round3(sharpness));
    } else {
      sharpnessClass = 'sharp';
    }
  }

  if (!asset.tags?.some((t) => t.trim())) {
    add('missing-tags', 'info', 'No tags; the asset will be hard to find in the Vault later.');
  }

  const penalty = issues.reduce(
    (sum, i) => sum + (i.severity === 'reject' ? 45 : i.severity === 'warn' ? 12 : 2), 0);
  const score = Math.max(0, 100 - penalty);
  return {
    assetId: asset.id, kind, format, formatSupported,
    score, grade: gradeOf(score), issues,
    metrics: { megapixels, coverScale, cropLoss, aspectRatio, sizeClass, sharpnessClass },
  };
}

// ---------------------------------------------------------------------------
// Duplicate / near-duplicate detection
// ---------------------------------------------------------------------------

const COPY_MARKERS = /\b(copy|final|edit|edited|new|untitled|img|dsc|pxl|screenshot|download)\b/g;

/** Normalised comparison name: no extension, no copy markers, no separators. */
export function normalizedAssetName(name: string): string {
  return name
    .normalize('NFKC').toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/, '')
    .replace(/\(\d+\)/g, ' ')
    .replace(/[-_]+/g, ' ')
    .replace(COPY_MARKERS, ' ')
    .replace(/\bv\d+\b/g, ' ')
    .replace(/[^\p{L}\p{M}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

const tokenSet = (s: string) => new Set(s.split(' ').filter(Boolean));
function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const t of a) if (b.has(t)) shared++;
  return shared / (a.size + b.size - shared);
}

/** Name similarity in [0, 1]: best of token overlap and edit-distance ratio. */
export function nameSimilarity(a: string, b: string): number {
  const na = normalizedAssetName(a);
  const nb = normalizedAssetName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const editRatio = 1 - levenshtein(na, nb) / Math.max(na.length, nb.length);
  return round3(Math.max(jaccard(tokenSet(na), tokenSet(nb)), editRatio));
}

function perceptualDistance(a?: string, b?: string): number | null {
  if (!a || !b) return null;
  const ha = a.trim().toLowerCase().replace(/^0x/, '');
  const hb = b.trim().toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]+$/.test(ha) || !/^[0-9a-f]+$/.test(hb) || ha.length !== hb.length) return null;
  let distance = 0;
  for (let i = 0; i < ha.length; i++) {
    let xor = parseInt(ha[i], 16) ^ parseInt(hb[i], 16);
    while (xor) { distance += xor & 1; xor >>= 1; }
  }
  return distance;
}

const normTags = (asset: GateAsset) =>
  new Set((asset.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean));

function comparePair(a: GateAsset, b: GateAsset, options: GateOptions): DuplicatePair | null {
  const reasons: string[] = [];
  const hashA = a.contentHash?.trim().toLowerCase();
  const hashB = b.contentHash?.trim().toLowerCase();
  if (hashA && hashB && hashA === hashB) {
    return { aId: a.id, bId: b.id, kind: 'exact', similarity: 1, reasons: ['identical content hash'] };
  }
  const nameSim = nameSimilarity(a.name, b.name);
  const tagOverlap = jaccard(normTags(a), normTags(b));
  const pDist = perceptualDistance(a.perceptualHash, b.perceptualHash);
  const pMax = options.perceptualHashMaxDistance ?? 6;
  const nameThreshold = options.nearNameSimilarity ?? 0.85;
  let similarity = 0;
  if (pDist !== null && pDist <= pMax) {
    reasons.push(`perceptual hash distance ${pDist}`);
    const bits = (a.perceptualHash!.trim().replace(/^0x/i, '').length) * 4;
    similarity = Math.max(similarity, bits ? 1 - pDist / bits : 1);
  }
  if (nameSim >= 1) {
    reasons.push('same normalised name');
    similarity = Math.max(similarity, 0.95);
  } else if (nameSim >= nameThreshold && tagOverlap >= 0.5) {
    reasons.push(`similar name (${nameSim}) and overlapping tags (${round3(tagOverlap)})`);
    similarity = Math.max(similarity, nameSim);
  } else if (nameSim >= 0.92 && assetKind(a) === assetKind(b)) {
    reasons.push(`very similar name (${nameSim})`);
    similarity = Math.max(similarity, nameSim);
  }
  if (!reasons.length) return null;
  return { aId: a.id, bId: b.id, kind: 'near', similarity: round3(similarity), reasons };
}

export function findDuplicates(
  assets: readonly GateAsset[], options: GateOptions = {},
): DuplicateReport {
  const pairs: DuplicatePair[] = [];
  for (let i = 0; i < assets.length; i++) {
    for (let j = i + 1; j < assets.length; j++) {
      if (assets[i].id === assets[j].id) continue;
      const pair = comparePair(assets[i], assets[j], options);
      if (pair) pairs.push(pair);
    }
  }
  pairs.sort((x, y) =>
    x.aId.localeCompare(y.aId) || x.bId.localeCompare(y.bId) || x.kind.localeCompare(y.kind));

  // Connected groups via union-find over the pairs.
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) && parent.get(root) !== root) root = parent.get(root)!;
    parent.set(id, root);
    return root;
  };
  for (const p of pairs) {
    if (!parent.has(p.aId)) parent.set(p.aId, p.aId);
    if (!parent.has(p.bId)) parent.set(p.bId, p.bId);
    parent.set(find(p.aId), find(p.bId));
  }
  const byRoot = new Map<string, string[]>();
  for (const id of parent.keys()) {
    const root = find(id);
    byRoot.set(root, [...(byRoot.get(root) ?? []), id]);
  }
  const groups = [...byRoot.values()]
    .map((g) => g.sort())
    .filter((g) => g.length >= 2)
    .sort((x, y) => x[0].localeCompare(y[0]) || x.length - y.length);
  return { pairs, groups };
}

// ---------------------------------------------------------------------------
// Tag suggestion from filename / caption keywords (English, Bengali, Hindi)
// ---------------------------------------------------------------------------

/** concept tag -> keywords: English, romanised Bengali/Hindi, Bengali, Hindi. */
const TAG_KEYWORDS: Record<string, readonly string[]> = {
  village: ['village', 'gram', 'gaon', 'গ্রাম', 'गाँव', 'गांव'],
  river: ['river', 'nodi', 'nadi', 'নদী', 'नदी'],
  forest: ['forest', 'jungle', 'bon', 'বন', 'জঙ্গল', 'जंगल'],
  mountain: ['mountain', 'hill', 'pahar', 'পাহাড়', 'पहाड़'],
  sea: ['sea', 'ocean', 'beach', 'somudro', 'samundar', 'সমুদ্র', 'समुद्र'],
  city: ['city', 'town', 'shohor', 'shahar', 'শহর', 'शहर'],
  market: ['market', 'bazaar', 'bazar', 'বাজার', 'बाज़ार', 'बाजार'],
  school: ['school', 'education', 'student', 'shikkha', 'স্কুল', 'শিক্ষা', 'स्कूल', 'शिक्षा'],
  hospital: ['hospital', 'health', 'doctor', 'clinic', 'shastho', 'হাসপাতাল', 'স্বাস্থ্য', 'अस्पताल', 'स्वास्थ्य'],
  farm: ['farm', 'field', 'crop', 'khet', 'khamar', 'ক্ষেত', 'খামার', 'खेत'],
  rain: ['rain', 'monsoon', 'brishti', 'barish', 'বৃষ্টি', 'बारिश'],
  night: ['night', 'raat', 'রাত', 'रात'],
  sunset: ['sunset', 'sunrise', 'surjasto', 'সূর্যাস্ত', 'सूर्यास्त'],
  goat: ['goat', 'chagol', 'bakri', 'ছাগল', 'बकरी'],
  cow: ['cow', 'goru', 'gaay', 'গরু', 'गाय'],
  food: ['food', 'rice', 'meal', 'khabar', 'khana', 'খাবার', 'खाना'],
  festival: ['festival', 'utsob', 'tyohar', 'উৎসব', 'त्योहार'],
  boat: ['boat', 'nouka', 'naav', 'নৌকা', 'नाव'],
  road: ['road', 'street', 'rasta', 'sadak', 'রাস্তা', 'सड़क'],
  bridge: ['bridge', 'setu', 'pul', 'সেতু', 'पुल'],
  child: ['child', 'children', 'kid', 'shishu', 'baccha', 'শিশু', 'बच्चा'],
  woman: ['woman', 'women', 'girl', 'mohila', 'mahila', 'মহিলা', 'নারী', 'महिला'],
  man: ['man', 'men', 'boy', 'purush', 'পুরুষ', 'पुरुष'],
  elderly: ['elderly', 'old', 'grandmother', 'grandfather', 'বৃদ্ধ', 'बुजुर्ग'],
  map: ['map', 'মানচিত্র', 'मानचित्र', 'नक्शा'],
  money: ['money', 'price', 'cost', 'taka', 'paisa', 'টাকা', 'पैसा'],
  flood: ['flood', 'bonna', 'baadh', 'বন্যা', 'बाढ़'],
  drought: ['drought', 'dry', 'khora', 'খরা', 'सूखा'],
  phone: ['phone', 'mobile', 'computer', 'মোবাইল', 'मोबाइल'],
  music: ['music', 'song', 'gaan', 'gaana', 'গান', 'संगीत', 'गाना'],
  chart: ['chart', 'graph', 'data', 'statistics'],
  train: ['train', 'railway', 'ট্রেন', 'ट्रेन'],
  home: ['home', 'house', 'bari', 'ghar', 'বাড়ি', 'घर'],
};

const STOP_TOKENS = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'img', 'dsc', 'pxl',
  'copy', 'final', 'edit', 'edited', 'new', 'untitled', 'screenshot',
  'download', 'image', 'photo', 'video', 'asset', 'file',
]);

const tokenize = (text: string): string[] =>
  text.normalize('NFKC').toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/, '')
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);

export function suggestTags(
  input: { name: string; caption?: string; tags?: readonly string[] },
  options: { maxTags?: number } = {},
): TagSuggestion[] {
  const existing = new Set((input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean));
  const best = new Map<string, TagSuggestion>();
  const offer = (s: TagSuggestion) => {
    if (existing.has(s.tag)) return;
    const prev = best.get(s.tag);
    if (!prev || s.confidence > prev.confidence) best.set(s.tag, s);
  };

  const sources: { text: string; source: TagSuggestion['source']; dict: number; generic: number }[] = [
    { text: input.name, source: 'filename', dict: 0.8, generic: 0.45 },
    ...(input.caption ? [{ text: input.caption, source: 'caption' as const, dict: 0.9, generic: 0 }] : []),
  ];
  for (const { text, source, dict, generic } of sources) {
    const tokens = tokenize(text);
    for (const [tag, keywords] of Object.entries(TAG_KEYWORDS)) {
      // Exact token, or token carrying a suffix (Bengali/Hindi inflections,
      // English plurals): "নদীর", "rivers", "গ্রামে" still match their keyword.
      const matched = tokens.find((t) =>
        keywords.some((k) => t === k || (k.length >= 3 && t.startsWith(k) && t.length - k.length <= 3)));
      if (matched) offer({ tag, source, confidence: dict, matched });
    }
    if (generic > 0) {
      const keywords = new Set(Object.values(TAG_KEYWORDS).flat());
      for (const token of tokens) {
        if (token.length >= 4 && !STOP_TOKENS.has(token) && !keywords.has(token) && !/^\d+$/.test(token)) {
          offer({ tag: token, source, confidence: generic, matched: token });
        }
      }
    }
  }
  return [...best.values()]
    .sort((a, b) => b.confidence - a.confidence || a.tag.localeCompare(b.tag))
    .slice(0, options.maxTags ?? 8);
}

// ---------------------------------------------------------------------------
// Library health + import decision
// ---------------------------------------------------------------------------

export function libraryHealthReport(
  assets: readonly GateAsset[], options: GateOptions = {},
): LibraryHealth {
  const audits = assets.map((a) => auditAsset(a, options));
  const duplicates = findDuplicates(assets, options);
  const duplicateAssets = new Set(duplicates.pairs.flatMap((p) => [p.aId, p.bId]));
  const exactDuplicateAssets = new Set(
    duplicates.pairs.filter((p) => p.kind === 'exact').flatMap((p) => [p.aId, p.bId]));
  const has = (audit: AssetAudit, code: string) => audit.issues.some((i) => i.code === code);
  const count = (fn: (a: AssetAudit) => boolean) => audits.filter(fn).length;

  const counts: LibraryHealth['counts'] = {
    missingTags: count((a) => has(a, 'missing-tags')),
    oversized: count((a) => a.metrics.sizeClass === 'oversized'),
    large: count((a) => a.metrics.sizeClass === 'large'),
    duplicateAssets: duplicateAssets.size,
    exactDuplicateAssets: exactDuplicateAssets.size,
    unsupportedFormat: count((a) => has(a, 'unsupported-format') || has(a, 'partial-format-support')),
    lowResolution: count((a) => has(a, 'low-resolution') || has(a, 'resolution-too-low')),
    blurry: count((a) => a.metrics.sharpnessClass === 'blurry' || a.metrics.sharpnessClass === 'soft'),
    missingDimensions: count((a) => has(a, 'missing-dimensions')),
  };
  const issuesByCode: Record<string, number> = {};
  for (const audit of audits) {
    for (const issue of audit.issues) issuesByCode[issue.code] = (issuesByCode[issue.code] ?? 0) + 1;
  }

  const total = assets.length;
  const share = (n: number) => (total ? n / total : 0);
  const score = total === 0 ? 100 : Math.max(0, Math.round(100
    - 30 * share(counts.exactDuplicateAssets)
    - 15 * share(counts.duplicateAssets - counts.exactDuplicateAssets)
    - 20 * share(counts.oversized)
    - 15 * share(counts.unsupportedFormat)
    - 10 * share(counts.lowResolution)
    - 10 * share(counts.missingTags)
    - 5 * share(counts.blurry)
    - 5 * share(counts.large)));

  const recommendations: string[] = [];
  if (counts.exactDuplicateAssets) {
    recommendations.push(`${counts.exactDuplicateAssets} asset(s) are exact duplicates; keeping one copy of each frees space without losing anything.`);
  }
  if (counts.duplicateAssets > counts.exactDuplicateAssets) {
    recommendations.push(`${counts.duplicateAssets - counts.exactDuplicateAssets} asset(s) look like near-duplicates; review the pairs before removing any.`);
  }
  if (counts.oversized) recommendations.push(`${counts.oversized} oversized asset(s) exceed the low-end size budget; compress or downscale them.`);
  if (counts.unsupportedFormat) recommendations.push(`${counts.unsupportedFormat} asset(s) use formats the browser editor cannot reliably decode; convert them.`);
  if (counts.lowResolution) recommendations.push(`${counts.lowResolution} asset(s) must be upscaled to fill the frame; prefer higher-resolution originals where available.`);
  if (counts.missingTags) recommendations.push(`${counts.missingTags} asset(s) have no tags; suggested tags can be applied from filenames and captions.`);
  if (counts.blurry) recommendations.push(`${counts.blurry} asset(s) measure soft or blurry; check them at full frame before use.`);
  if (!recommendations.length && total) recommendations.push('Library is healthy: no duplicates, oversized files, or missing tags found.');

  return {
    total, score, grade: gradeOf(score), counts, issuesByCode, duplicates,
    flagged: audits
      .map((a) => ({
        id: a.assetId,
        codes: a.issues.filter((i) => i.severity !== 'info').map((i) => i.code),
      }))
      .filter((f) => f.codes.length),
    recommendations,
  };
}

/**
 * Decide whether a candidate asset should enter the Vault, given the
 * existing library (for duplicate checks). Pure advice; imports nothing.
 */
export function decideImport(
  candidate: GateAsset,
  library: readonly GateAsset[] = [],
  options: GateOptions = {},
): ImportVerdict {
  const audit = auditAsset(candidate, options);
  const duplicates = library
    .filter((a) => a.id !== candidate.id)
    .map((a) => comparePair(candidate, a, options))
    .filter((p): p is DuplicatePair => p !== null)
    .sort((x, y) => y.similarity - x.similarity || x.bId.localeCompare(y.bId));
  const suggestedTags = suggestTags(candidate);

  const reasons: string[] = [];
  let decision: ImportDecision = 'accept';
  for (const issue of audit.issues) {
    if (issue.severity === 'reject') { decision = 'reject'; reasons.push(issue.message); }
    else if (issue.severity === 'warn') {
      if (decision === 'accept') decision = 'warn';
      reasons.push(issue.message);
    }
  }
  for (const dup of duplicates) {
    if (dup.kind === 'exact') {
      decision = 'reject';
      reasons.push(`Exact duplicate of existing asset "${dup.bId}" (${dup.reasons.join(', ')}); importing it adds nothing.`);
    } else {
      if (decision === 'accept') decision = 'warn';
      reasons.push(`Possible near-duplicate of existing asset "${dup.bId}" (${dup.reasons.join(', ')}).`);
    }
  }
  if (!candidate.tags?.some((t) => t.trim())) {
    if (decision === 'accept') decision = 'warn';
    reasons.push(suggestedTags.length
      ? `No tags supplied; suggested: ${suggestedTags.map((s) => s.tag).join(', ')}.`
      : 'No tags supplied and none could be suggested from the name or caption.');
  }
  if (decision === 'accept') reasons.push('Passes format, resolution, aspect, and size checks with no duplicates found.');
  return { decision, reasons, audit, duplicates, suggestedTags };
}
