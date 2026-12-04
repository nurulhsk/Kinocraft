import { useMemo, useState } from 'react';
import { ArrowRight, Plus, Search } from 'lucide-react';
import { TEMPLATES } from '../data/templates';
import type { AspectRatio, TemplateItem } from '../types/studio';

interface TemplatesViewProps {
  onUseTemplate: (template: TemplateItem) => void;
  onCreateBlank: () => void;
}

type CategoryFilter = 'All' | TemplateItem['category'];
type RatioFilter = 'All' | AspectRatio;

const CATEGORIES: CategoryFilter[] = ['All', 'Product', 'Marketing', 'Education', 'Social'];
const RATIOS: RatioFilter[] = ['All', '9:16', '16:9', '1:1', '4:5'];

export function TemplatesView({ onUseTemplate, onCreateBlank }: TemplatesViewProps) {
  const [category, setCategory] = useState<CategoryFilter>('All');
  const [ratio, setRatio] = useState<RatioFilter>('All');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TEMPLATES.filter((t) => {
      if (category !== 'All' && t.category !== category) return false;
      if (ratio !== 'All' && t.aspectRatio !== ratio) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [category, ratio, query]);

  return (
    <main className="flex-1 overflow-y-auto studio-scroll pb-24 md:pb-12">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 space-y-8">
        {/* Header Row */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#252A36] pb-6">
          <div className="space-y-2 max-w-2xl">
            <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[#F4F6F8] text-balance">
              Customizable Explainer Templates
            </h1>
            <p className="text-sm md:text-base text-[#9AA3B2]">
              Pick a multi-scene storyboard, edit headlines and data blocks on the drag-and-drop canvas, and export directly for social feeds.
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateBlank}
            className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#1D222D] hover:bg-[#272E3D] border border-[#2F3647] text-sm font-semibold text-[#F4F6F8] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Start Blank Video</span>
          </button>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Filter templates by category"
              className="flex items-center gap-1 p-1 rounded-lg bg-[#151820] border border-[#252A36] overflow-x-auto"
            >
              {CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    aria-pressed={active}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#FF5722] text-white'
                        : 'text-[#9AA3B2] hover:text-[#F4F6F8]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            <div
              role="group"
              aria-label="Filter templates by aspect ratio"
              className="flex items-center gap-1 p-1 rounded-lg bg-[#151820] border border-[#252A36]"
            >
              {RATIOS.map((r) => {
                const active = ratio === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRatio(r)}
                    aria-pressed={active}
                    className={`px-2.5 py-1.5 rounded-md font-mono text-xs tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#252B39] text-[#F4F6F8]'
                        : 'text-[#9AA3B2] hover:text-[#F4F6F8]'
                    }`}
                  >
                    {r}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative w-full lg:w-72">
            <Search
              className="w-4 h-4 text-[#9AA3B2] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="template-search" className="sr-only">
              Search templates
            </label>
            <input
              id="template-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search templates..."
              className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#151820] border border-[#252A36] text-sm text-[#F4F6F8] placeholder:text-[#6B7486] focus:outline-none focus:border-[#FF5722]"
            />
          </div>
        </div>

        {/* Templates Grid */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-[#252A36] bg-[#151820] p-12 text-center space-y-3">
            <p className="text-base font-medium text-[#F4F6F8]">
              No templates match your current filters
            </p>
            <p className="text-sm text-[#9AA3B2]">
              Reset the category or aspect ratio filter to browse all starter storyboards.
            </p>
            <button
              type="button"
              onClick={() => {
                setCategory('All');
                setRatio('All');
                setQuery('');
              }}
              className="mt-2 min-h-[40px] px-4 py-2 rounded-lg bg-[#252B39] hover:bg-[#31394B] text-sm font-medium text-[#F4F6F8] cursor-pointer transition-colors"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((tpl) => (
              <article
                key={tpl.id}
                className="group rounded-2xl bg-[#161922] border border-[#252A36] hover:border-[#3E475B] overflow-hidden flex flex-col transition-colors"
              >
                <div className="relative aspect-[16/10] w-full bg-[#0F1115] overflow-hidden">
                  {tpl.thumbnailUrl ? (
                    <img
                      src={tpl.thumbnailUrl}
                      alt={tpl.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div
                      className="w-full h-full bg-gradient-to-br from-[#141821] via-[#1B212E] to-[#11141B] flex items-center justify-center p-4 group-hover:scale-[1.02] transition-transform duration-300"
                      aria-label={`${tpl.name} artwork preview`}
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-24 h-36 rounded-2xl border-2 border-[#3C4559] bg-[#0F1115] p-2 flex flex-col gap-2 shadow-xl">
                          <div className="w-1.5 h-1.5 rounded-full bg-[#343C4F] mx-auto" />
                          <div className="rounded-lg bg-[#FF5722] p-2">
                            <div className="h-1.5 w-10 rounded bg-white/90" />
                            <div className="h-1 w-7 rounded bg-white/60 mt-1" />
                          </div>
                          <div className="flex-1 rounded-lg bg-[#191E29] border border-white/10 p-1.5 flex items-end gap-1">
                            <span className="flex-1 h-4 rounded-t bg-[#3A4356]" />
                            <span className="flex-1 h-7 rounded-t bg-[#56627B]" />
                            <span className="flex-1 h-10 rounded-t bg-[#FF5722]" />
                          </div>
                        </div>
                        <div className="space-y-2 w-28">
                          <div className="rounded-lg bg-[#1C222F] border border-[#2D3547] p-2">
                            <span className="font-mono text-sm font-bold text-[#FF5722] tabular-nums block">
                              3 min
                            </span>
                            <span className="text-[10px] text-[#CBD5E1] block">
                              Mobile Edit Flow
                            </span>
                          </div>
                          <div className="rounded-lg bg-[#1C222F] border border-[#2D3547] p-2 space-y-1">
                            <div className="h-1.5 w-16 rounded bg-[#E2E8F0]/75" />
                            <div className="h-1 w-20 rounded bg-[#9AA3B2]/50" />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#161922] via-transparent to-black/20"
                  />
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    {/* Clean unboxed metadata — zero pills */}
                    <div className="flex items-center gap-2 text-xs text-[#9AA3B2] tabular-nums">
                      <span>{tpl.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{tpl.aspectRatio}</span>
                      <span aria-hidden="true">·</span>
                      <span>{tpl.sceneCount} scenes</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{tpl.durationSec}s</span>
                    </div>

                    <h2 className="font-display text-lg font-semibold text-[#F4F6F8]">
                      {tpl.name}
                    </h2>
                    <p className="text-sm text-[#9AA3B2] leading-relaxed">
                      {tpl.description}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onUseTemplate(tpl)}
                    aria-label={`Customize ${tpl.name} template`}
                    className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-[#232836] hover:bg-[#FF5722] text-[#F4F6F8] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <span>Customize in Editor</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
