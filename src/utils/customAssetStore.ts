import type {
  AssetCategory,
  EntranceAnimation,
  LibraryAsset,
} from '../types/studio';

export const ALLOWED_IMPORT_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

export const MAX_CUSTOM_ASSET_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file

export function resolveImportImageMime(name:string,type:string):string {
  const declared=type.trim().toLowerCase();
  const extension=name.toLowerCase().split('.').pop() ?? '';
  const known:Record<string,string>={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',svg:'image/svg+xml'};
  return declared && declared!=='application/octet-stream' ? declared : known[extension] ?? '';
}
/** Preserve alpha for PNG and WebP when resizing; never relabel JPEG as WebP. */
export function optimizedImageMime(mime:string):string {return mime==='image/png'||mime==='image/webp'?'image/png':'image/jpeg';}

export function cleanImportedAssetName(filename: string): string {
  const withoutExt = filename.replace(/\.[^/.]+$/, '');
  const normalized = withoutExt
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return 'Imported Asset';
  return normalized.slice(0, 64);
}

/**
 * Computes normalized stage percentage dimensions (width, height) that preserve
 * an imported image's aspect ratio comfortably inside the 16:9 / vertical stage.
 */
export function computeStageSizeForImage(
  naturalWidth: number,
  naturalHeight: number
): { width: number; height: number } {
  const w = Math.max(1, naturalWidth || 16);
  const h = Math.max(1, naturalHeight || 9);
  const ratio = w / h;

  if (ratio >= 1.35) {
    // Landscape photo / banner / screenshot
    const width = 46;
    const height = Math.round(Math.max(20, Math.min(54, (width * 16) / (9 * ratio))));
    return { width, height };
  }
  if (ratio <= 0.8) {
    // Portrait / mobile screenshot
    const height = 56;
    const width = Math.round(Math.max(18, Math.min(42, (height * 9 * ratio) / 16)));
    return { width, height };
  }
  // Square / logo / icon graphic
  const width = 32;
  const height = Math.round(Math.max(24, Math.min(54, (width * 16) / (9 * ratio))));
  return { width, height };
}

export function createImportedLibraryAsset(params: {
  id?: string;
  name: string;
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  mimeType: string;
  fileSize?: number;
  tags?: string[];
  importedAt?: string;
}): LibraryAsset {
  const cleanName = cleanImportedAssetName(params.name);
  const { width, height } = computeStageSizeForImage(params.naturalWidth, params.naturalHeight);
  const id =
    params.id ||
    `custom-asset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  const extLabel =
    params.mimeType === 'image/svg+xml'
      ? 'SVG Vector'
      : params.mimeType === 'image/png'
      ? 'PNG Image'
      : params.mimeType === 'image/webp'
      ? 'WebP Image'
      : params.mimeType === 'image/gif'
      ? 'GIF Graphic'
      : 'Photo';

  const baseTags = cleanName
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  return {
    id,
    name: cleanName,
    category: 'Visuals',
    industry: 'Imported',
    tags: Array.from(new Set(['imported', 'custom', extLabel.toLowerCase(), ...baseTags, ...(params.tags ?? [])])),
    description: `Imported ${extLabel} (${Math.round(params.naturalWidth)}×${Math.round(params.naturalHeight)}px) ready for any scene.`,
    thumbnailUrl: params.dataUrl,
    previewKind: 'image',
    isCustom: true,
    customMimeType: params.mimeType,
    customFileSize: params.fileSize,
    importedAt: params.importedAt ?? new Date().toISOString(),
    elementTemplate: {
      type: 'image',
      label: cleanName,
      width,
      height,
      imageUrl: params.dataUrl,
      color: '#F4F6F8',
      fontSize: 16,
      opacity: 1,
      animation: 'zoom-in',
      easing: 'ease-out',
      animDuration: 0.55,
      delay: 0.1,
      loopAnimation: 'none',
      exitAnimation: 'fade-out',
    },
  };
}

export interface MergedCatalogFilterOptions {
  category?: AssetCategory | 'All' | 'Imported';
  industry?: string;
  animation?: EntranceAnimation | 'all';
  query?: string;
  favoritesOnly?: boolean;
  favoriteIds?: ReadonlySet<string>;
  page?: number;
  pageSize?: number;
}

export interface MergedCatalogResult {
  items: LibraryAsset[];
  totalMatches: number;
  totalPages: number;
  currentPage: number;
}

export function filterMergedAssetCatalog(
  builtInCatalog: readonly LibraryAsset[],
  customAssets: readonly LibraryAsset[],
  options: MergedCatalogFilterOptions = {}
): MergedCatalogResult {
  const {
    category = 'All',
    industry = 'All',
    animation = 'all',
    query = '',
    favoritesOnly = false,
    favoriteIds,
    page = 1,
    pageSize = 24,
  } = options;

  const q = query.trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

  // Put user-imported assets first so newly imported media is immediately visible
  const sourcePool =
    category === 'Imported'
      ? customAssets
      : category === 'All' || category === 'Visuals'
      ? [...customAssets, ...builtInCatalog]
      : builtInCatalog;

  const matched: LibraryAsset[] = [];

  for (let i = 0; i < sourcePool.length; i++) {
    const item = sourcePool[i];
    if (category === 'Imported') {
      if (!item.isCustom) continue;
    } else if (category !== 'All' && item.category !== category) {
      continue;
    }

    if (industry !== 'All' && item.industry !== industry) continue;
    if (animation !== 'all' && item.elementTemplate.animation !== animation) continue;
    if (favoritesOnly && (!favoriteIds || !favoriteIds.has(item.id))) continue;

    if (tokens.length > 0) {
      const hay = `${item.name} ${item.category} ${item.industry} ${item.description} ${item.tags.join(' ')}`.toLowerCase();
      let allHit = true;
      for (let t = 0; t < tokens.length; t++) {
        if (!hay.includes(tokens[t])) {
          allHit = false;
          break;
        }
      }
      if (!allHit) continue;
    }

    matched.push(item);
  }

  const totalMatches = matched.length;
  const totalPages = Math.max(1, Math.ceil(totalMatches / pageSize));
  const currentPage = Math.max(1, Math.min(page, totalPages));
  const start = (currentPage - 1) * pageSize;

  return {
    items: matched.slice(start, start + pageSize),
    totalMatches,
    totalPages,
    currentPage,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Browser Image Reading & IndexedDB Persistence (Supports High-Res Imports)
// ─────────────────────────────────────────────────────────────────────────────

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result==='string' && reader.result.startsWith('data:') ? resolve(reader.result) : reject(Error('Image serialization failed'));
    reader.onerror = () => reject(reader.error ?? Error('Image read failed'));
    reader.onabort = () => reject(Error('Image read cancelled'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src: string, name: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const cleanup=()=>{clearTimeout(timer);img.onload=null;img.onerror=null;};
    const fail=()=>{cleanup();img.removeAttribute('src');reject(Error(`Invalid, corrupted or timed out image: ${name}`));};
    const timer=setTimeout(fail,30000);
    img.onload=()=>{cleanup();resolve(img);};
    img.onerror=fail;
    img.src=src;
  });
}

/** Calculate the raster target without upscaling tiny dimensions. */
export function optimizedRasterSize(width:number,height:number,maxEdge=1600):{width:number;height:number}{
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0||!Number.isFinite(maxEdge)||maxEdge<1)throw Error('Invalid image dimensions');
  const scale=Math.min(1,maxEdge/Math.max(width,height));
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}

async function resizeRaster(img:HTMLImageElement,mime:string):Promise<Blob>{
  const canvas=document.createElement('canvas');
  const size=optimizedRasterSize(img.naturalWidth,img.naturalHeight);
  canvas.width=size.width;canvas.height=size.height;
  try{
    const ctx=canvas.getContext('2d');
    if(!ctx)throw Error('Image resize unavailable');
    ctx.drawImage(img,0,0,size.width,size.height);
    return await new Promise<Blob>((resolve,reject)=>{canvas.toBlob(blob=>blob?.size?resolve(blob):reject(Error('Image encoding failed')),optimizedImageMime(mime),0.88);});
  }finally{canvas.width=0;canvas.height=0;}
}

export async function importImageFilesToLibraryAssets(
  files: File[]
): Promise<{ assets: LibraryAsset[]; rejected: string[] }> {
  const assets: LibraryAsset[] = [];
  const rejected: string[] = [];
  for (const file of files) {
    const resolvedMime=resolveImportImageMime(file.name,file.type||'');
    if(!ALLOWED_IMPORT_IMAGE_MIMES.has(resolvedMime)){rejected.push(`${file.name} (unsupported type)`);continue;}
    if(!file.size){rejected.push(`${file.name} (empty file)`);continue;}
    if(file.size>MAX_CUSTOM_ASSET_FILE_BYTES){rejected.push(`${file.name} (exceeds 25 MB limit)`);continue;}
    let url:string|undefined;
    let img:HTMLImageElement|undefined;
    try{
      // Decode from a temporary object URL, not an expanded base64 string.
      const typed=file.type===resolvedMime?file:file.slice(0,file.size,resolvedMime);
      url=URL.createObjectURL(typed);
      img=await loadImageElement(url,file.name);
      const natW=img.naturalWidth,natH=img.naturalHeight;
      if(!natW||!natH)throw Error('Invalid image dimensions');
      const needsResize=resolvedMime!=='image/svg+xml'&&resolvedMime!=='image/gif'&&(Math.max(natW,natH)>1600||file.size>2_500_000);
      let output:Blob=typed;
      if(needsResize){
        const encoded=await resizeRaster(img,resolvedMime);
        // Do not inflate an otherwise already small raster by changing its encoding.
        if(Math.max(natW,natH)>1600||encoded.size<typed.size)output=encoded;
      }
      if(output.size>MAX_CUSTOM_ASSET_FILE_BYTES)throw Error('Optimized asset exceeds size limit');
      // Free the temporary decode source before serializing the final durable format.
      img.removeAttribute('src');img=undefined;
      URL.revokeObjectURL(url);url=undefined;
      const finalDataUrl=await readBlobAsDataUrl(output);
      assets.push(createImportedLibraryAsset({name:file.name,dataUrl:finalDataUrl,naturalWidth:natW,naturalHeight:natH,mimeType:output.type||resolvedMime,fileSize:file.size}));
    }catch{
      rejected.push(`${file.name} (could not prepare image)`);
    }finally{
      img?.removeAttribute('src');
      if(url)URL.revokeObjectURL(url);
    }
  }
  return {assets,rejected};
}

const DB_NAME = 'kinocraft_custom_assets_v1';
const STORE_NAME = 'assets';
const FALLBACK_LS_KEY = 'kinocraft_custom_assets_fallback_v1';

function openAssetsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      let blocked=false;
      req.onsuccess = () => {if(blocked){req.result.close();return;}req.result.onversionchange=()=>req.result.close();resolve(req.result);};
      req.onerror = () => resolve(null);
      req.onblocked = () => {blocked=true;resolve(null);};
    } catch {
      resolve(null);
    }
  });
}

export async function loadCustomAssetsFromDb(): Promise<LibraryAsset[]> {
  const db = await openAssetsDb();
  if (db) {
    try {
      const records = await new Promise<LibraryAsset[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => reject(req.error);
      });
      db.close();
      return records.sort((a, b) => (b.importedAt ?? '').localeCompare(a.importedAt ?? ''));
    } catch {
      db.close();
    }
  }

  try {
    const raw = localStorage.getItem(FALLBACK_LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LibraryAsset[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

/** All library mutations complete durably before the UI reports success. */
async function mutateVisualStore(run:(store:IDBObjectStore)=>void):Promise<void> {
 const db=await openAssetsDb();if(!db)throw Error('Asset storage unavailable. Check browser storage or close other Kinocraft tabs.');
 try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE_NAME,'readwrite');tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('Asset storage aborted'));tx.onerror=()=>reject(tx.error??Error('Asset storage failed'));try{run(tx.objectStore(STORE_NAME));}catch(error){tx.abort();reject(error);}});}finally{db.close();}
}
export async function saveCustomAssetsToDb(assets:LibraryAsset[]):Promise<void>{
 if(!assets.length)return;
 await mutateVisualStore(store=>{for(const asset of assets)store.put(asset);});
}
export async function deleteCustomAssetFromDb(assetId:string):Promise<void>{
 await mutateVisualStore(store=>{store.delete(assetId);});
}
export async function writeVaultVisual(asset:LibraryAsset|string):Promise<void>{
 if(typeof asset==='string')await deleteCustomAssetFromDb(asset);else await saveCustomAssetsToDb([asset]);
}

/** Remove old personal library records without touching saved project scene media. */
export async function clearLegacyVaultVisuals():Promise<void>{
 const db=await openAssetsDb();if(!db)throw Error('Asset storage unavailable');
 try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE_NAME,'readwrite');tx.objectStore(STORE_NAME).clear();tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{db.close();}
 try{localStorage.removeItem(FALLBACK_LS_KEY);}catch{/* storage unavailable */}
}
