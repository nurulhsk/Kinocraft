import { useMemo, useRef, useState } from 'react';
import { Copy, FolderOpen, Plus, Search, Trash2 } from 'lucide-react';
import {buildProjectBackup,restoreProjectBackup} from '../utils/projectBackup';
import type { VideoProject } from '../types/studio';
import { formatTimecode, getTotalDuration } from '../utils/timeline';

interface ProjectsViewProps {
  projects: VideoProject[];
  activeProjectId: string;
  onOpenProject: (projectId: string) => void;
  onCreateBlank: () => void;
  onDuplicateProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onRestoreProject: (project: VideoProject) => void;
}

export function ProjectsView({
  projects,
  activeProjectId,
  onOpenProject,
  onCreateBlank,
  onDuplicateProject,
  onDeleteProject,
  onRestoreProject,
}: ProjectsViewProps) {
  const [query, setQuery] = useState('');
  const [backupBusy,setBackupBusy]=useState(false);
  const backupLock=useRef(false);
  const [backupStatus,setBackupStatus]=useState('');
  async function backup(project:VideoProject){if(backupLock.current)return;backupLock.current=true;setBackupBusy(true);setBackupStatus('Preparing portable backup…');try{const {blob,remoteCount}=await buildProjectBackup(project);const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=(project.name.replace(/[^\p{L}\p{N} _-]/gu,'_').slice(0,80)||'project')+'.kinocraft.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);setBackupStatus('Backup prepared. Check your downloads.'+(remoteCount?' External URLs remain linked, not embedded.':''));}catch(e){setBackupStatus(String(e));}finally{backupLock.current=false;setBackupBusy(false);}}
  async function restore(file:File){if(backupLock.current)return;backupLock.current=true;setBackupBusy(true);setBackupStatus('Checking backup…');try{const p=await restoreProjectBackup(file);onRestoreProject(p);setBackupStatus('Restored as a separate project. Check autosave status.');}catch(e){setBackupStatus(String(e));}finally{backupLock.current=false;setBackupBusy(false);}}


  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.aspectRatio.includes(q)
    );
  }, [projects, query]);

  return (
    <main className="flex-1 overflow-y-auto studio-scroll pb-24 md:pb-12">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#252A36] pb-6">
          <div className="space-y-2">
            <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-[#F4F6F8]">
              Your Explainer Projects
            </h1>
            <p className="text-sm md:text-base text-[#9AA3B2]">
              Projects are stored in this browser on your device. Check autosave status before leaving and download a backup to protect important work.
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateBlank}
            className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#FF5722] hover:bg-[#FF6B3D] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>New Blank Video</span>
          </button>
        </div>

        <section className="rounded-xl border border-[#252A36] bg-[#151820] p-4 space-y-2">
          <h2 className="text-sm font-semibold text-[#F4F6F8]">Project protection</h2>
          <p className="text-xs text-[#9AA3B2]">Download a portable project backup from its card. Restore a backup as a separate project without replacing existing work.</p>
          <label className="inline-block text-sm text-[#FF946E] cursor-pointer">Restore project backup <input type="file" accept=".json" disabled={backupBusy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void restore(f);}} className="block text-xs mt-2"/></label>
          <p role="status" className="text-xs text-[#CBD5E1]">{backupStatus}</p>
        </section>
        {/* Search */}
        <div className="flex items-center justify-between gap-4">
          <p className="text-xs text-[#9AA3B2] tabular-nums">
            {filtered.length} {filtered.length === 1 ? 'project' : 'projects'} saved
          </p>
          <div className="relative w-full max-w-xs">
            <Search
              className="w-4 h-4 text-[#9AA3B2] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="projects-search" className="sr-only">
              Search saved projects
            </label>
            <input
              id="projects-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter projects..."
              className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#151820] border border-[#252A36] text-sm text-[#F4F6F8] placeholder:text-[#6B7486] focus:outline-none focus:border-[#FF5722]"
            />
          </div>
        </div>

        {/* Projects List */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-[#252A36] bg-[#151820] p-12 text-center space-y-3">
            <p className="text-base font-medium text-[#F4F6F8]">
              No matching projects found
            </p>
            <p className="text-sm text-[#9AA3B2]">
              Try a different search term or create a brand-new explainer video.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((proj) => {
              const isCurrent = proj.id === activeProjectId;
              const firstImg =
                proj.scenes[0]?.backgroundImage ||
                proj.scenes[0]?.elements.find((e) => e.imageUrl)?.imageUrl;
              const totalSec = getTotalDuration(proj.scenes);

              return (
                <article
                  key={proj.id}
                  className={`rounded-2xl border overflow-hidden flex flex-col transition-colors ${
                    isCurrent
                      ? 'bg-[#1A1F29] border-[#FF5722]/70'
                      : 'bg-[#161922] border-[#252A36] hover:border-[#3E475B]'
                  }`}
                >
                  <div
                    className="h-36 w-full relative overflow-hidden flex items-center justify-center p-4"
                    style={{
                      backgroundColor: proj.scenes[0]?.backgroundColor || '#14171F',
                      backgroundImage: proj.scenes[0]?.backgroundGradient,
                    }}
                  >
                    {firstImg ? (
                      <img
                        src={firstImg}
                        alt={proj.name}
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover opacity-85"
                      />
                    ) : (
                      <span className="font-display text-base font-bold text-[#F4F6F8] text-center line-clamp-2 px-4">
                        {proj.scenes[0]?.elements[0]?.text || proj.name}
                      </span>
                    )}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#161922] via-transparent to-black/25"
                    />
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs text-[#9AA3B2] tabular-nums">
                        <span className="font-mono">{proj.aspectRatio}</span>
                        <span aria-hidden="true">·</span>
                        <span>{proj.scenes.length} scenes</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{formatTimecode(totalSec)}</span>
                        {isCurrent && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#FF6B3D] font-medium">Open</span>
                          </>
                        )}
                      </div>
                      <h2 className="font-display text-base font-semibold text-[#F4F6F8] truncate">
                        {proj.name}
                      </h2>
                      <p className="text-xs text-[#6B7486]">
                        Updated {proj.updatedAt}
                      </p>
                    </div>

                    <button type="button" disabled={backupBusy} onClick={()=>void backup(proj)} className="text-xs text-[#FF946E] text-left disabled:opacity-40">Download project backup</button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="flex-1 min-h-[40px] px-3 py-2 rounded-lg bg-[#232836] hover:bg-[#FF5722] text-[#F4F6F8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Open in Editor</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateProject(proj.id)}
                        aria-label={`Duplicate ${proj.name}`}
                        className="min-w-[40px] min-h-[40px] rounded-lg bg-[#1D222D] hover:bg-[#2A3142] text-[#CBD5E1] flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteProject(proj.id)}
                        disabled={backupBusy || projects.length <= 1}
                        aria-label={`Delete ${proj.name}`}
                        className="min-w-[40px] min-h-[40px] rounded-lg bg-[#1D222D] hover:bg-[#DC2626] disabled:opacity-30 disabled:cursor-not-allowed text-[#CBD5E1] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
