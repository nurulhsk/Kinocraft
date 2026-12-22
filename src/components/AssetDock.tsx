import { memo } from 'react';
import { useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ASSET_CATEGORIES,
  getBuiltInAssetCatalog,
  getCuratedAssetCatalog,
} from '../data/assetCatalog';
import { AUDIO_TRACKS } from '../data/library';
import type {
  AssetCategory,
  AudioTrack,
  BackgroundMusicConfig,
  LibraryAsset,
  VoiceoverTrackMeta,
} from '../types/studio';
import { filterMergedAssetCatalog } from '../utils/customAssetStore';
import { VOXSCORE_PROFILE_MAP } from '../utils/voxScoreEngine';
import { AssetPreviewThumb } from './AssetPreviewThumb';

type DockMode = 'Assets' | 'Audio';
const DOCK_PAGE_SIZE = 16;

interface AssetDockProps {
  activeAudioTrackId: string | null;
  backgroundMusic: BackgroundMusicConfig;
  voiceover?: VoiceoverTrackMeta | null;
  previewingAudioId: string | null;
  favoriteAssetIds: ReadonlySet<string>;
  customAssets: LibraryAsset[];
  isImportingAssets?: boolean;
  onImportAssets: (files: FileList | File[]) => void;
  onDeleteCustomAsset: (assetId: string) => void;
  onToggleFavoriteAsset: (assetId: string) => void;
  onAddAsset: (asset: LibraryAsset) => void;
  onSelectAudioTrack: (track: AudioTrack) => void;
  onToggleAudioPreview: (track: AudioTrack) => void;
  onOpenPulseCut: () => void;
  onOpenVoxScore: () => void;
}

function AssetDockImpl({
  activeAudioTrackId,
  backgroundMusic,
  voiceover,
  previewingAudioId,
  favoriteAssetIds,
  customAssets,
  isImportingAssets = false,
  onImportAssets,
  onDeleteCustomAsset,
  onToggleFavoriteAsset,
  onAddAsset,
  onSelectAudioTrack,
  onToggleAudioPreview,
  onOpenPulseCut,
  onOpenVoxScore,
}: AssetDockProps) {
  const fullCatalog = useMemo(() => getBuiltInAssetCatalog(), []);
  const catalog = useMemo(() => getCuratedAssetCatalog(fullCatalog), [fullCatalog]);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<DockMode>('Assets');
  const [category, setCategory] = useState<AssetCategory | 'All' | 'Imported'>('Graphics');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [isFileDragOver, setIsFileDragOver] = useState(false);

  const searchResult = useMemo(
    () =>
      filterMergedAssetCatalog(favoritesOnly ? fullCatalog : catalog, customAssets, {
        category,
        query,
        favoritesOnly,
        favoriteIds: favoriteAssetIds,
        page,
        pageSize: DOCK_PAGE_SIZE,
      }),
    [fullCatalog, catalog, customAssets, category, query, favoritesOnly, favoriteAssetIds, page]
  );

  const filteredAudio = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return AUDIO_TRACKS;
    return AUDIO_TRACKS.filter(
      (t) => t.title.toLowerCase().includes(q) || t.mood.toLowerCase().includes(q)
    );
  }, [query]);

  const handleFilesImported = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onImportAssets(files);
    setMode('Assets');
    setCategory('Imported');
    setFavoritesOnly(false);
    setQuery('');
    setPage(1);
  };

  return (
    <aside
      aria-label="Built-in Asset Library"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsFileDragOver(true);
        }
      }}
      onDragLeave={() => setIsFileDragOver(false)}
      onDrop={(e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          setIsFileDragOver(false);
          handleFilesImported(e.dataTransfer.files);
        }
      }}
      className={`flex flex-col h-full bg-[#151820] border-r overflow-hidden transition-colors ${
        isFileDragOver ? 'border-[#FF5722] ring-1 ring-inset ring-[#FF5722]/60' : 'border-[#252A36]'
      }`}
    >
      {/* Header & Search */}
      <div className="p-3.5 border-b border-[#252A36] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-[#F4F6F8] truncate">
              Asset Library
            </h2>
            <span
              data-testid="dock-asset-total"
              className="block font-mono text-[10px] text-[#9AA3B2] tabular-nums"
            >
              {(catalog.length + customAssets.length).toLocaleString()} total
              {customAssets.length > 0 ? ` · ${customAssets.length} imported` : ''}
            </span>
          </div>

          <input
            ref={importInputRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg"
            className="sr-only"
            aria-label="Import custom image or SVG assets"
            onChange={(e) => {
              const files = e.target.files;
              handleFilesImported(files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={isImportingAssets}
            onClick={() => importInputRef.current?.click()}
            data-testid="dock-import-assets-btn"
            className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] disabled:opacity-60 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {isImportingAssets ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>Import</span>
          </button>
        </div>

        {/* Assets vs Audio Toggle + Favorites Filter */}
        <div className="flex items-center gap-1.5">
          <div className="flex-1 grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#0F1115] border border-[#252A36]">
            {(['Assets', 'Audio'] as const).map((tab) => {
              const active = mode === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setMode(tab)}
                  aria-pressed={active}
                  className={`py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#252B39] text-[#F4F6F8]'
                      : 'text-[#9AA3B2] hover:text-[#F4F6F8]'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          {mode === 'Assets' && (
            <button
              type="button"
              onClick={() => {
                setFavoritesOnly((prev) => !prev);
                setCategory('All');
                setPage(1);
              }}
              aria-pressed={favoritesOnly}
              aria-label="Filter starred assets"
              title="Starred assets"
              className={`min-w-[34px] min-h-[30px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                favoritesOnly
                  ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                  : 'border-[#252A36] bg-[#0F1115] text-[#9AA3B2] hover:text-[#F4F6F8]'
              }`}
            >
              <Star className="w-3.5 h-3.5" fill={favoritesOnly ? 'currentColor' : 'none'} />
            </button>
          )}
        </div>

        <div className="relative">
          <Search
            className="w-4 h-4 text-[#9AA3B2] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="dock-asset-search" className="sr-only">
            Browse curated graphics & assets
          </label>
          <input
            id="dock-asset-search"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={mode === 'Audio' ? 'Search audio loops...' : 'Search graphics, icons, charts...'}
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#0F1115] border border-[#2A303E] text-xs text-[#F4F6F8] placeholder:text-[#6B7486] focus:outline-none focus:border-[#FF5722] transition-colors"
          />
        </div>

        {mode === 'Assets' && (
          <div>
            <label htmlFor="dock-category-select" className="sr-only">
              Filter by category
            </label>
            <select
              id="dock-category-select"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as AssetCategory | 'All' | 'Imported');
                setPage(1);
              }}
              className="w-full h-8 px-2.5 rounded-lg bg-[#0F1115] border border-[#252A36] text-xs text-[#F4F6F8] focus:outline-none focus:border-[#FF5722]"
            >
              <option value="All">
                All Categories ({(catalog.length + customAssets.length).toLocaleString()})
              </option>
              <option value="Imported">Imported ({customAssets.length})</option>
              {ASSET_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Scrollable Items */}
      <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-3">
        {mode === 'Audio' ? (
          <div className="space-y-3">
            {/* Featured PulseCut Voiceover-to-Scenes Launcher */}
            <div className="p-3 rounded-xl bg-[#1E1715] border border-[#FF5722]/50 space-y-2">
              <div className="flex items-center gap-2">
                <AudioWaveform className="w-4 h-4 text-[#FF5722] shrink-0" aria-hidden="true" />
                <p className="text-xs font-semibold text-[#F4F6F8] truncate">
                  PulseCut™ Voiceover Sync
                </p>
              </div>
              <p className="text-[11px] text-[#B8C0CC] leading-relaxed">
                {voiceover
                  ? `Active: ${voiceover.name} (${voiceover.beatTimes.length} beats synced)`
                  : 'Add any voiceover audio to auto-generate scenes from breath pauses & vocal beats.'}
              </p>
              <button
                type="button"
                onClick={onOpenPulseCut}
                className="w-full min-h-[34px] rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                {voiceover ? 'Open PulseCut Analyzer' : 'Add Voiceover & Auto-Build'}
              </button>
            </div>

            {/* VoxScore Voice-Reactive Background Music Launcher */}
            <div className="p-3 rounded-xl bg-[#111D19] border border-[#10B981]/50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Music className="w-4 h-4 text-[#34D399] shrink-0" aria-hidden="true" />
                  <p className="text-xs font-semibold text-[#F4F6F8] truncate">
                    VoxScore™ Reactive Music
                  </p>
                </div>
                <span className="text-[10px] font-mono text-[#34D399] shrink-0">
                  {backgroundMusic.reactiveEnabled ? 'AUTO' : 'MANUAL'}
                </span>
              </div>
              <p className="text-[11px] text-[#A8C4BA] leading-relaxed">
                {backgroundMusic.reactiveEnabled
                  ? `${VOXSCORE_PROFILE_MAP[backgroundMusic.profile].label} · ducks ${Math.round(
                      backgroundMusic.duckDepth * 100
                    )}% & carves ${backgroundMusic.vocalPocketDb.toFixed(1)}dB vocal pocket.`
                  : 'Enable voice-reactive ducking, vocal-pocket EQ & pause swells.'}
              </p>
              <button
                type="button"
                onClick={onOpenVoxScore}
                className="w-full min-h-[34px] rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#071611] text-xs font-semibold cursor-pointer transition-colors"
              >
                Open VoxScore™ Music Studio
              </button>
            </div>

            {filteredAudio.length === 0 ? (
              <p className="text-sm text-[#9AA3B2] py-6 text-center">
                No audio tracks match "{query}".
              </p>
            ) : (
              filteredAudio.map((track) => {
              const isSelected = activeAudioTrackId === track.id;
              const isPlaying = previewingAudioId === track.id;
              return (
                <div
                  key={track.id}
                  className={`p-3 rounded-xl border transition-colors ${
                    isSelected
                      ? 'bg-[#211A18] border-[#FF5722]/60'
                      : 'bg-[#1B1F29] border-[#272D3B] hover:border-[#3A4356]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F4F6F8] truncate">
                        {track.title}
                      </p>
                      <p className="text-xs text-[#9AA3B2] tabular-nums">
                        {track.mood} · {track.bpm} BPM
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleAudioPreview(track)}
                        aria-label={isPlaying ? `Stop previewing ${track.title}` : `Preview ${track.title}`}
                        className="min-w-[34px] min-h-[34px] rounded-lg bg-[#0F1115] border border-[#2A303E] hover:border-[#FF5722] text-[#F4F6F8] flex items-center justify-center cursor-pointer transition-colors"
                      >
                        {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectAudioTrack(track)}
                        className={`px-2.5 min-h-[34px] rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#FF5722] text-white'
                            : 'bg-[#252B39] hover:bg-[#31394B] text-[#F4F6F8]'
                        }`}
                      >
                        {isSelected ? 'Applied' : 'Use'}
                      </button>
                    </div>
                  </div>
                  <div className="mt-2.5 h-6 flex items-end gap-[2px]" aria-hidden="true">
                    {track.waveform.map((val, idx) => (
                      <span
                        key={idx}
                        className={`flex-1 rounded-sm ${
                          isSelected ? 'bg-[#FF5722]/80' : 'bg-[#4B5568]'
                        }`}
                        style={{ height: `${Math.round(val * 100)}%` }}
                      />
                    ))}
                  </div>
                </div>
              );
            })
            )}
          </div>
        ) : searchResult.items.length === 0 ? (
          <div className="text-center py-8 px-2 space-y-3">
            {category === 'Imported' && !query && !favoritesOnly ? (
              <div className="p-4 rounded-xl border border-dashed border-[#343C50] bg-[#10131A] space-y-2.5">
                <Upload className="w-5 h-5 text-[#FF5722] mx-auto" aria-hidden="true" />
                <p className="text-xs font-medium text-[#F4F6F8]">No imported assets yet</p>
                <p className="text-[11px] text-[#9AA3B2] leading-relaxed">
                  Import PNG, JPG, WebP, GIF, or SVG logos and photos, or drop files right here.
                </p>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-xs font-semibold text-white cursor-pointer transition-colors"
                >
                  Choose Files
                </button>
              </div>
            ) : (
              <>
                <p className="text-xs text-[#9AA3B2]">
                  {favoritesOnly
                    ? 'No starred assets yet. Tap the star icon on any asset.'
                    : `No library assets match "${query}".`}
                </p>
                {(query || favoritesOnly || category !== 'All') && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setFavoritesOnly(false);
                      setCategory('All');
                      setPage(1);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#252B39] text-xs font-medium text-[#F4F6F8] cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {searchResult.items.map((asset) => {
              const isFav = favoriteAssetIds.has(asset.id);
              return (
                <div
                  key={asset.id}
                  draggable
                  data-testid={asset.isCustom ? 'dock-imported-asset-card' : undefined}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-kinocraft-asset', asset.id);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  className="group rounded-xl bg-[#1B1F29] border border-[#272D3B] hover:border-[#49536A] overflow-hidden flex flex-col transition-colors"
                >
                  <div className="relative h-20 w-full bg-[#11141B] overflow-hidden flex items-center justify-center p-2">
                    <AssetPreviewThumb asset={asset} compact />
                    <span
                      className="absolute top-1.5 left-1 text-[#6B7486] opacity-60 group-hover:opacity-100 pointer-events-none"
                      aria-hidden="true"
                    >
                      <GripVertical className="w-3 h-3" />
                    </span>
                    <div className="absolute top-1 right-1 flex items-center gap-0.5">
                      {asset.isCustom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCustomAsset(asset.id);
                          }}
                          aria-label={`Delete imported asset ${asset.name}`}
                          className="p-1 rounded bg-[#0F1117]/80 text-[#9AA3B2] opacity-0 group-hover:opacity-100 hover:text-[#EF4444] cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavoriteAsset(asset.id);
                        }}
                        aria-label={isFav ? `Unstar ${asset.name}` : `Star ${asset.name}`}
                        className={`p-1 rounded cursor-pointer transition-colors ${
                          isFav
                            ? 'text-[#F59E0B]'
                            : 'text-[#6B7486] opacity-0 group-hover:opacity-100 hover:text-[#F4F6F8]'
                        }`}
                      >
                        <Star className="w-3 h-3" fill={isFav ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                  </div>

                  <div className="p-2 flex flex-col gap-1.5 flex-1 justify-between">
                    <div>
                      <p className="text-[11px] font-medium text-[#F4F6F8] leading-snug line-clamp-1">
                        {asset.name}
                      </p>
                      <p className="text-[10px] text-[#9AA3B2] truncate">
                        {asset.isCustom ? 'Imported' : asset.category}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddAsset(asset)}
                      aria-label={`Add ${asset.name} to scene`}
                      className="w-full min-h-[30px] px-2 py-1 rounded-lg bg-[#252B39] hover:bg-[#FF5722] text-[#F4F6F8] text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Compact Pagination Footer */}
      {mode === 'Assets' && searchResult.totalMatches > 0 && (
        <div className="px-3.5 py-2 border-t border-[#252A36] bg-[#12151C] flex items-center justify-between gap-2 shrink-0">
          <span className="font-mono text-[11px] text-[#9AA3B2] tabular-nums">
            {searchResult.totalMatches.toLocaleString()} items
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={searchResult.currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous asset page"
              className="w-7 h-7 rounded-md bg-[#1D222D] hover:bg-[#272E3D] disabled:opacity-35 text-[#F4F6F8] flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[11px] text-[#CBD5E1] tabular-nums px-1">
              {searchResult.currentPage}/{searchResult.totalPages}
            </span>
            <button
              type="button"
              disabled={searchResult.currentPage >= searchResult.totalPages}
              onClick={() => setPage((p) => Math.min(searchResult.totalPages, p + 1))}
              aria-label="Next asset page"
              className="w-7 h-7 rounded-md bg-[#1D222D] hover:bg-[#272E3D] disabled:opacity-35 text-[#F4F6F8] flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}

export const AssetDock = memo(AssetDockImpl);
