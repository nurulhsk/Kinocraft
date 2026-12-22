import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export type AdvancedSection = { id: string; title: string; content: ReactNode };

/** UI-only disclosure state. Never changes project data when opened or closed. */
export function AdvancedInspector({ sections }: { sections: AdvancedSection[] }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  if (!sections.length) return null;
  return <section className="space-y-2 border-t border-[#252A36] pt-3" aria-label="Advanced controls">
    <h3 className="text-xs font-semibold text-[#9AA3B2]">Advanced Controls</h3>
    {sections.map(({id,title,content}) => <div key={id} className="rounded-lg border border-[#303846] min-w-0">
      <button type="button" aria-expanded={expanded === id} onClick={() => setExpanded(old => old === id ? null : id)} className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-[#CBD5E1] hover:bg-[#252B39] rounded-lg">
        <span>{title}</span><ChevronDown aria-hidden="true" className={`w-3.5 h-3.5 shrink-0 transition-transform ${expanded === id ? 'rotate-180' : ''}`} />
      </button>
      {/* Keep drafts in the mounted editor while switching sections. Hidden controls cannot receive focus. */}
      <div hidden={expanded !== id} className="p-2 min-w-0">{content}</div>
    </div>)}
  </section>;
}
