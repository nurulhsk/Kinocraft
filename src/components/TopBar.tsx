import { memo } from 'react';
import { ChevronLeft, Clapperboard, FolderOpen, LayoutTemplate, Library, PenTool, Share2 } from 'lucide-react';
import type { StudioView } from '../types/studio';
import { BUILD_STAMP } from '../buildStamp';

interface TopBarProps {
  activeView: StudioView;
  onSelectView: (view: StudioView) => void;
  onOpenExport: () => void;
  onOpenVectorForge?: () => void;
}

const NAV_ITEMS: Array<{ id: StudioView; label: string; icon: typeof Clapperboard }> = [
  { id: 'editor', label: 'Editor', icon: Clapperboard },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'projects', label: 'Projects', icon: FolderOpen },
];

function TopBarImpl({ activeView, onSelectView, onOpenExport, onOpenVectorForge }: TopBarProps) {
  return (
    <>
      {/* Desktop & Mobile Top App Bar — Strict 3-zone contract */}
      <header className={`${activeView==='editor'?'hidden lg:flex':'flex'} sticky top-0 z-30 shrink-0 min-h-[48px] lg:h-14 w-full bg-[#12151C]/95 backdrop-blur-md border-b border-[#252A36] px-3 md:px-6 items-center justify-between gap-2 lg:gap-8`}>
        {/* Zone 1: Single text element wordmark */}
        {activeView==='editor'&&<button type="button" onClick={()=>onSelectView('projects')} className="lg:hidden min-h-[44px] flex items-center gap-1 text-sm text-[#CBD5E1]" aria-label="Back to projects"><ChevronLeft className="w-5 h-5"/>Projects</button>}
        <button
          type="button"
          onClick={() => onSelectView('editor')}
          className={`${activeView==='editor'?'hidden lg:block':'block'} font-display text-lg font-bold tracking-tight text-[#F4F6F8] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5722] rounded`}
        >
          KinoCraft
        </button>
        {/* Build stamp: changes on every deploy, so Alisha can tell
            from outside whether the live code updated. */}
        <span
          title="If this stamp changed after refreshing, the new code is live"
          className="hidden md:inline-block shrink-0 rounded-md border border-[#252A36] bg-[#191D26] px-2 py-1 text-[11px] font-medium tabular-nums text-[#9AA3B2] whitespace-nowrap"
        >
          {BUILD_STAMP}
        </span>

        {/* Zone 2: 4 concise single-line nav links (desktop) */}
        <nav
          aria-label="Primary Studio Navigation"
          className={activeView==='editor'?"hidden lg:flex items-center gap-7":"hidden md:flex items-center gap-7"}
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF5722] rounded ${
                  isActive
                    ? 'text-[#F4F6F8]'
                    : 'text-[#9AA3B2] hover:text-[#F4F6F8]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-[17px] h-0.5 bg-[#FF5722]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-2 shrink-0">
          {onOpenVectorForge && <button type="button" aria-label="Vector Forge" onClick={onOpenVectorForge} className="min-h-[38px] px-2 md:px-3 rounded-lg border border-white/15 flex items-center gap-2 text-sm hover:bg-white/10">
            <PenTool className="w-4 h-4" aria-hidden="true"/><span className="hidden sm:inline">Vector Forge</span>
          </button>}
          <button
            type="button"
            onClick={onOpenExport}
            className="min-h-[38px] md:min-h-[38px] px-4 py-2 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] active:scale-[0.98] text-white text-xs md:text-sm font-semibold inline-flex items-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Export Video</span>
          </button>
        </div>
      </header>

      {/* Mobile Android Bottom Navigation Bar (56px height; 52 + 56 = 108px <= 15% of 844px) */}
      {activeView!=='editor'&&<nav
        aria-label="Mobile Bottom Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#12151C]/95 backdrop-blur-md border-t border-[#252A36] grid grid-cols-4 items-center px-1"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg transition-colors cursor-pointer ${
                isActive ? 'text-[#FF5722]' : 'text-[#9AA3B2] hover:text-[#F4F6F8]'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>}
    </>
  );
}

export const TopBar = memo(TopBarImpl);
