import { Keyboard, X } from 'lucide-react';
import { SHORTCUT_GROUPS } from '../data/shortcuts';

export { SHORTCUT_GROUPS };

interface ShortcutsModalProps {
  onClose: () => void;
}

export function ShortcutsModal({ onClose }: ShortcutsModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-[3px] border border-[var(--wf-border-strong)] bg-[var(--wf-panel)] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--wf-border)] flex items-center justify-between bg-[var(--wf-surface-subtle)]">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[var(--wf-terminal)]" />
            <h2 className="text-sm font-semibold text-[var(--wf-text)]">Keyboard Shortcuts</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="w-7 h-7 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 max-h-[75vh] overflow-y-auto wf-scroll grid grid-cols-1 md:grid-cols-2 gap-4">
          {SHORTCUT_GROUPS.map((group) => (
            <section
              key={group.title}
              className={`space-y-2 ${group.title === 'View, Search & Panels' ? 'md:col-span-2' : ''}`}
            >
              <h3 className="text-[10.5px] font-mono uppercase tracking-wider text-[var(--wf-text-subtle)] border-b border-[var(--wf-border)] pb-1">
                {group.title}
              </h3>
              <div className="divide-y divide-[var(--wf-border)] rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)]">
                {group.items.map((item) => (
                  <div
                    key={item.keys}
                    className="px-2.5 py-1.5 flex items-center justify-between gap-3 text-[11.5px]"
                  >
                    <span className="text-[var(--wf-text-muted)]">{item.description}</span>
                    <kbd className="shrink-0 px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] flex items-center justify-between text-[11px] text-[var(--wf-text-subtle)]">
          <span>On macOS, use Cmd in place of Ctrl.</span>
          <button
            type="button"
            onClick={onClose}
            className="h-7 px-3 rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-surface)] text-xs font-medium text-[var(--wf-text)] hover:border-[var(--wf-terminal)]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
