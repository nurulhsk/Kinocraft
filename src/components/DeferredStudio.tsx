import { Component, Suspense, useEffect, useState, type ReactNode } from 'react';

function StudioNotice({ failed, onClose }: { failed?: boolean; onClose: () => void }) {
  return <div role="dialog" aria-modal="true" aria-label="Studio loading" className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
    <div className="w-[min(360px,90vw)] rounded-xl border border-[#303746] bg-[#171B23] p-5 shadow-xl text-[#F4F6F8]">
      <p role={failed ? 'alert' : 'status'} className="text-sm font-semibold">{failed ? 'Studio could not load' : 'Opening studio…'}</p>
      <p className="mt-2 text-xs text-[#AAB4C4]">{failed ? 'Close this window, save your work and reload KinoCraft before trying again.' : 'Loading the tools for this workspace.'}</p>
      <button autoFocus type="button" onClick={onClose} className="mt-4 rounded-md border border-[#485365] px-3 py-2 text-xs hover:bg-white/10">{failed ? 'Close' : 'Cancel'}</button>
    </div>
  </div>;
}

class StudioBoundary extends Component<{ children: ReactNode; open: boolean; onClose: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return this.props.open ? <StudioNotice failed onClose={this.props.onClose}/> : null;
    return this.props.children;
  }
}

// Keep previously always-mounted dialogs alive after first use, preserving their draft state.
export function DeferredStudio({ open, onClose, children, retain = false }: { open: boolean; onClose: () => void; children: ReactNode; retain?: boolean }) {
  const [visited, setVisited] = useState(false);
  useEffect(() => { if (open && retain) setVisited(true); }, [open, retain]);
  if (!open && !(retain && visited)) return null;
  return <StudioBoundary open={open} onClose={onClose}><Suspense fallback={open ? <StudioNotice onClose={onClose}/> : null}>{children}</Suspense></StudioBoundary>;
}
