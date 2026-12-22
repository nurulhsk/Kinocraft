import { useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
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
  INDUSTRY_PACKS,
  getBuiltInAssetCatalog,
  getCuratedAssetCatalog,
  getCatalogCategoryCounts,
} from '../data/assetCatalog';
import { AUDIO_TRACKS } from '../data/library';
import type {
  AssetCategory,
  AudioTrack,
  EntranceAnimation,
  LibraryAsset,
} from '../types/studio';
import { filterMergedAssetCatalog } from '../utils/customAssetStore';
import { AssetPreviewThumb } from './AssetPreviewThumb';

interface LibraryViewProps {
  activeSceneTitle: string;
  activeAudioTrackId: string | null;
  previewingAudioId: string | null;
  favoriteAssetIds: ReadonlySet<string>;
  customAssets: LibraryAsset[];
  isImportingAssets?: boolean;
  onImportAssets: (files: FileList | File[]) => void;
  onDeleteCustomAsset: (assetId: string) => void;
  onToggleFavoriteAsset: (assetId: string) => void;
  onAddAssetAndOpenEditor: (asset: LibraryAsset) => void;
  onSelectAudioTrack: (track: AudioTrack) => void;
  onToggleAudioPreview: (track: AudioTrack) => void;
}

const PAGE_SIZE = 32;

export function LibraryView({
  activeSceneTitle,
  activeAudioTrackId,
  previewingAudioId,
  favoriteAssetIds,
  customAssets,
  isImportingAssets = false,
  onImportAssets,
  onDeleteCustomAsset,
  onToggleFavoriteAsset,
  onAddAssetAndOpenEditor,
  onSelectAudioTrack,
  onToggleAudioPreview,
}: LibraryViewProps) {
  const fullCatalog = useMemo(() => getBuiltInAssetCatalog(), []);
  const catalog = useMemo(() => getCuratedAssetCatalog(fullCatalog), [fullCatalog]);
  const categoryCounts = useMemo(() => getCatalogCategoryCounts(catalog), [catalog]);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [category, setCategory] = useState<AssetCategory | 'All' | 'Imported'>('Graphics');
  const [industry, setIndustry] = useState<string>('All');
  const [animation, setAnimation] = useState<EntranceAnimation | 'all'>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [isFileDragOver, setIsFileDragOver] = useState(false);

  const result = useMemo(
    () =>
      filterMergedAssetCatalog(favoritesOnly ? fullCatalog : catalog, customAssets, {
        category,
        industry,
        animation,
        query,
        favoritesOnly,
        favoriteIds: favoriteAssetIds,
        page,
        pageSize: PAGE_SIZE,
      }),
    [fullCatalog, catalog, customAssets, category, industry, animation, query, favoritesOnly, favoriteAssetIds, page]
  );

  const rangeStart = result.totalMatches === 0 ? 0 : (result.currentPage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(result.totalMatches, result.currentPage * PAGE_SIZE);

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onImportAssets(files);
    setCategory('Imported');
    setIndustry('All');
    setAnimation('all');
    setFavoritesOnly(false);
    setQuery('');
    setPage(1);
  };

  return (
    <main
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
          handleFilesSelected(e.dataTransfer.files);
        }
      }}
      className={`flex-1 overflow-y-auto studio-scroll pb-24 md:pb-12 transition-colors ${
        isFileDragOver ? 'ring-2 ring-inset ring-[#FF5722]/70 bg-[#151218]' : ''
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#252A36] pb-6">
          <div className="space-y-2 max-w-2xl">
            <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[#F4F6F8] text-balance">
              Explainer Asset Library
            </h1>
            <p
              data-testid="library-catalog-summary"
              className="text-sm md:text-base text-[#9AA3B2] tabular-nums"
            >
              {(catalog.length + customAssets.length).toLocaleString()} editable assets
              {customAssets.length > 0 ? ` (${customAssets.length} imported by you)` : ''} across {ASSET_CATEGORIES.length} categories — import your own logos, photos, and SVGs or browse built-in icons, charts, mockups, and motion blocks for "{activeSceneTitle}".
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full lg:w-auto">
            <input
              ref={importInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg"
              className="sr-only"
              aria-label="Import custom assets into library"
              onChange={(e) => {
                handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={isImportingAssets}
              onClick={() => importInputRef.current?.click()}
              data-testid="library-import-assets-btn"
              className="h-10 px-4 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {isImportingAssets ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Import Assets</span>
            </button>

            <div className="relative flex-1 lg:w-72">
              <Search
                className="w-4 h-4 text-[#9AA3B2] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="full-library-search" className="sr-only">
                Search built-in and imported assets
              </label>
              <input
                id="full-library-search"
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search rocket, funnel, imported..."
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#151820] border border-[#252A36] text-sm text-[#F4F6F8] placeholder:text-[#6B7486] focus:outline-none focus:border-[#FF5722]"
              />
            </div>
          </div>
        </div>

        {/* Multi-Facet Category & Pack Filters */}
        <section aria-labelledby="visual-assets-heading" className="space-y-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="visual-assets-heading" className="font-display text-lg font-semibold text-[#F4F6F8]">
                Graphics, Visuals, Text & Data Blocks
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="library-industry-select" className="sr-only">
                  Filter by industry pack
                </label>
                <select
                  id="library-industry-select"
                  value={industry}
                  onChange={(e) => {
                    setIndustry(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 px-3 rounded-lg bg-[#151820] border border-[#252A36] text-xs text-[#F4F6F8] focus:outline-none focus:border-[#FF5722]"
                >
                  <option value="All">All Industry Packs</option>
                  {INDUSTRY_PACKS.map((pack) => (
                    <option key={pack} value={pack}>
                      {pack}
                    </option>
                  ))}
                </select>

                <label htmlFor="library-animation-select" className="sr-only">
                  Filter by entrance animation
                </label>
                <select
                  id="library-animation-select"
                  value={animation}
                  onChange={(e) => {
                    setAnimation(e.target.value as EntranceAnimation | 'all');
                    setPage(1);
                  }}
                  className="h-9 px-3 rounded-lg bg-[#151820] border border-[#252A36] text-xs text-[#F4F6F8] focus:outline-none focus:border-[#FF5722]"
                >
                  <option value="all">All Motion Curves</option>
                  <option value="slide-up">Slide Up</option>
                  <option value="slide-down">Slide Down</option>
                  <option value="slide-left">Slide Left</option>
                  <option value="slide-right">Slide Right</option>
                  <option value="pop">Pop Spring</option>
                  <option value="zoom-in">Zoom In</option>
                  <option value="bounce-in">Bounce Drop</option>
                  <option value="rotate-in">Rotate Swing</option>
                  <option value="blur-in">Focus Blur In</option>
                  <option value="fade">Fade In</option>
                  <option value="typewriter">Typewriter</option>
                </select>

                <button
                  type="button"
                  onClick={() => {
                    setFavoritesOnly((prev) => !prev);
                setCategory('All');
                    setPage(1);
                  }}
                  aria-pressed={favoritesOnly}
                  className={`h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    favoritesOnly
                      ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                      : 'border-[#252A36] bg-[#151820] text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  <Star className="w-3.5 h-3.5" fill={favoritesOnly ? 'currentColor' : 'none'} />
                  <span className="tabular-nums">Starred ({favoriteAssetIds.size})</span>
                </button>
              </div>
            </div>

            {/* Category Tabs with Exact Counts */}
            <div
              role="group"
              aria-label="Filter visual library assets by category"
              className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#151820] border border-[#252A36]"
            >
              <button
                type="button"
                onClick={() => {
                  setCategory('All');
                  setPage(1);
                }}
                aria-pressed={category === 'All'}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
                  category === 'All'
                    ? 'bg-[#FF5722] text-white'
                    : 'text-[#9AA3B2] hover:text-[#F4F6F8]'
                }`}
              >
                All ({(catalog.length + customAssets.length).toLocaleString()})
              </button>
              <button
                type="button"
                onClick={() => {
                  setCategory('Imported');
                  setPage(1);
                }}
                aria-pressed={category === 'Imported'}
                data-testid="library-tab-imported"
                className={`px-3 py-1.5 rounded-lg text-xs font-medium tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
                  category === 'Imported'
                    ? 'bg-[#FF5722] text-white'
                    : 'text-[#9AA3B2] hover:text-[#F4F6F8]'
                }`}
              >
                Imported ({customAssets.length})
              </button>
              {ASSET_CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setCategory(cat);
                      setPage(1);
                    }}
                    aria-pressed={active}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#FF5722] text-white'
                        : 'text-[#9AA3B2] hover:text-[#F4F6F8]'
                    }`}
                  >
                    {cat} ({categoryCounts[cat].toLocaleString()})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Results Summary & Top Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#9AA3B2]">
            <span data-testid="library-match-count" className="font-mono tabular-nums">
              Showing {rangeStart.toLocaleString()}–{rangeEnd.toLocaleString()} of{' '}
              {result.totalMatches.toLocaleString()} assets
            </span>

            {result.totalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={result.currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-[34px] px-2.5 rounded-lg bg-[#161922] border border-[#252A36] hover:border-[#3E475B] disabled:opacity-40 text-[#F4F6F8] inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <span className="font-mono tabular-nums text-[#CBD5E1]">
                  Page {result.currentPage} / {result.totalPages}
                </span>
                <button
                  type="button"
                  disabled={result.currentPage >= result.totalPages}
                  onClick={() => setPage((p) => Math.min(result.totalPages, p + 1))}
                  className="min-h-[34px] px-2.5 rounded-lg bg-[#161922] border border-[#252A36] hover:border-[#3E475B] disabled:opacity-40 text-[#F4F6F8] inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Asset Cards Grid */}
          {result.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#343C50] bg-[#151820] p-12 text-center space-y-3">
              {category === 'Imported' && !query && !favoritesOnly ? (
                <>
                  <Upload className="w-7 h-7 text-[#FF5722] mx-auto" aria-hidden="true" />
                  <p className="text-sm font-semibold text-[#F4F6F8]">
                    Import your own logos, photos, screenshots, or SVGs
                  </p>
                  <p className="text-xs text-[#9AA3B2] max-w-md mx-auto">
                    Drag and drop PNG, JPG, WebP, GIF, or SVG files anywhere on this page or click below to import multiple assets at once.
                  </p>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="min-h-[38px] px-4 py-2 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Choose Files to Import</span>
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-[#F4F6F8]">
                    No assets match your active filters
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCategory('All');
                      setIndustry('All');
                      setAnimation('all');
                      setFavoritesOnly(false);
                      setQuery('');
                      setPage(1);
                    }}
                    className="min-h-[38px] px-4 py-2 rounded-lg bg-[#252B39] hover:bg-[#31394B] text-xs font-semibold text-[#F4F6F8] cursor-pointer"
                  >
                    Reset All Filters
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {result.items.map((asset) => {
                const isFav = favoriteAssetIds.has(asset.id);
                return (
                  <div
                    key={asset.id}
                    data-testid={asset.isCustom ? 'library-imported-card' : undefined}
                    className="group rounded-2xl bg-[#161922] border border-[#252A36] hover:border-[#3E475B] overflow-hidden flex flex-col transition-colors"
                  >
                    <div className="relative h-32 bg-[#101319] flex items-center justify-center p-3 overflow-hidden">
                      <AssetPreviewThumb asset={asset} />
                      <div className="absolute top-2 right-2 flex items-center gap-1">
                        {asset.isCustom && (
                          <button
                            type="button"
                            onClick={() => onDeleteCustomAsset(asset.id)}
                            aria-label={`Delete imported asset ${asset.name}`}
                            className="w-8 h-8 rounded-lg bg-[#151820]/90 border border-[#2A303E] flex items-center justify-center text-[#9AA3B2] hover:text-[#EF4444] hover:border-[#EF4444]/50 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleFavoriteAsset(asset.id)}
                          aria-label={isFav ? `Unstar ${asset.name}` : `Star ${asset.name}`}
                          className={`w-8 h-8 rounded-lg bg-[#151820]/90 border border-[#2A303E] flex items-center justify-center cursor-pointer transition-colors ${
                            isFav
                              ? 'text-[#F59E0B] border-[#F59E0B]/50'
                              : 'text-[#9AA3B2] hover:text-white'
                          }`}
                        >
                          <Star className="w-3.5 h-3.5" fill={isFav ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <p className="text-[11px] text-[#9AA3B2] truncate">
                          {asset.isCustom ? 'Imported Asset' : asset.category} · {asset.industry} · {asset.elementTemplate.animation}
                        </p>
                        <h3 className="font-display text-sm font-semibold text-[#F4F6F8] mt-1 line-clamp-1">
                          {asset.name}
                        </h3>
                        <p className="text-xs text-[#9AA3B2] mt-1 leading-relaxed line-clamp-2">
                          {asset.description}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onAddAssetAndOpenEditor(asset)}
                        className="w-full min-h-[38px] px-3 py-2 rounded-lg bg-[#232836] hover:bg-[#FF5722] text-[#F4F6F8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Insert Into Scene</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Bottom Pagination Bar */}
          {result.totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                disabled={result.currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="min-h-[38px] px-3.5 rounded-lg bg-[#161922] border border-[#252A36] hover:border-[#3E475B] disabled:opacity-40 text-xs font-medium text-[#F4F6F8] inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>
              <span className="font-mono text-xs tabular-nums text-[#CBD5E1] px-3">
                Page {result.currentPage} of {result.totalPages}
              </span>
              <button
                type="button"
                disabled={result.currentPage >= result.totalPages}
                onClick={() => setPage((p) => Math.min(result.totalPages, p + 1))}
                className="min-h-[38px] px-3.5 rounded-lg bg-[#161922] border border-[#252A36] hover:border-[#3E475B] disabled:opacity-40 text-xs font-medium text-[#F4F6F8] inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </section>

        {/* Built-In Soundtracks Section */}
        <section aria-labelledby="audio-library-heading" className="space-y-4 pt-6 border-t border-[#252A36]">
          <div>
            <h2 id="audio-library-heading" className="font-display text-lg font-semibold text-[#F4F6F8]">
              Royalty-Free Background Soundtracks
            </h2>
            <p className="text-sm text-[#9AA3B2]">
              Audition studio loops directly in your browser and attach one to your active video project.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {AUDIO_TRACKS.map((track) => {
              const isSelected = activeAudioTrackId === track.id;
              const isPlaying = previewingAudioId === track.id;
              return (
                <div
                  key={track.id}
                  className={`p-4 rounded-2xl border flex items-center justify-between gap-4 transition-colors ${
                    isSelected
                      ? 'bg-[#211A18] border-[#FF5722]/60'
                      : 'bg-[#161922] border-[#252A36]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => onToggleAudioPreview(track)}
                      aria-label={isPlaying ? `Stop ${track.title}` : `Preview ${track.title}`}
                      className="w-11 h-11 rounded-xl bg-[#0F1115] border border-[#2A303E] hover:border-[#FF5722] text-[#F4F6F8] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                    >
                      {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    </button>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-semibold text-[#F4F6F8] truncate">
                        {track.title}
                      </h3>
                      <p className="text-xs text-[#9AA3B2] tabular-nums">
                        {track.mood} · {track.bpm} BPM · {track.durationLabel}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectAudioTrack(track)}
                    className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#FF5722] text-white'
                        : 'bg-[#232836] hover:bg-[#31394B] text-[#F4F6F8]'
                    }`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                    <span>{isSelected ? 'Selected' : 'Apply Track'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
