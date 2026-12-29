import {
  BookOpen,
  Edit3,
  Keyboard,
  Package,
  Search,
  Settings,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { NODE_STYLES, type NodeStyleName } from './CompactNodeBody';
import type { FlowNode, NodeDefinition } from '../types/flow';

interface SearchFlowsModalProps {
  flows: FlowNode[];
  tabs: FlowNode[];
  paletteMap: Map<string, NodeDefinition>;
  onJumpToNode: (nodeId: string, tabId?: string) => void;
  onClose: () => void;
}

export function SearchFlowsModal({
  flows,
  tabs,
  paletteMap,
  onJumpToNode,
  onClose,
}: SearchFlowsModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const tabMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tabs) map.set(t.id, String(t.label || t.name || 'Flow'));
    return map;
  }, [tabs]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return flows
      .filter((n) => n.type !== 'tab' && n.type !== 'subflow')
      .filter((n) => {
        if (!q) return true;
        const label = String(n.name || n.label || '').toLowerCase();
        const type = String(n.type || '').toLowerCase();
        const id = String(n.id || '').toLowerCase();
        const tabLabel = (n.z ? tabMap.get(n.z) : 'global')?.toLowerCase() || '';
        return label.includes(q) || type.includes(q) || id.includes(q) || tabLabel.includes(q);
      })
      .slice(0, 60);
  }, [flows, query, tabMap]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/60 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[min(560px,92vw)] border border-[var(--wf-border-strong)] bg-[var(--wf-panel)] shadow-2xl rounded-[3px] overflow-hidden">
        <div className="flex items-center gap-2.5 px-3.5 h-11 border-b border-[var(--wf-border)]">
          <Search className="w-4 h-4 text-[var(--wf-terminal)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search nodes by name, type, id, or flow..."
            className="flex-1 bg-transparent text-[13px] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="w-6 h-6 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto wf-scroll py-1">
          {results.length === 0 ? (
            <div className="px-4 py-8 text-center text-[12px] text-[var(--wf-text-subtle)]">
              No matching nodes found
            </div>
          ) : (
            results.map((n) => {
              const def = paletteMap.get(n.type);
              const tabName = n.z ? tabMap.get(n.z) || 'Flow' : 'Config';
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    onJumpToNode(n.id, n.z);
                    onClose();
                  }}
                  className="w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left hover:bg-[var(--wf-terminal)]/12 transition-colors border-b border-[var(--wf-border)]/40 last:border-b-0"
                >
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-[var(--wf-text)] truncate">
                      {String(n.name || n.label || def?.paletteLabel || n.type)}
                    </div>
                    <div className="text-[10.5px] font-mono text-[var(--wf-text-subtle)] truncate">
                      {n.type} · {n.id.slice(0, 8)}
                    </div>
                  </div>
                  <span className="text-[10.5px] font-mono px-1.5 py-0.5 rounded-[2px] border border-[var(--wf-border)] text-[var(--wf-text-muted)] shrink-0">
                    {tabName}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

interface ConfigNodesModalProps {
  configNodes: FlowNode[];
  allNodes: FlowNode[];
  editable: boolean;
  onEdit: (nodeId: string) => void;
  onDelete: (nodeId: string) => void;
  onClose: () => void;
}

export function ConfigNodesModal({
  configNodes,
  allNodes,
  editable,
  onEdit,
  onDelete,
  onClose,
}: ConfigNodesModalProps) {
  const usageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    const cfgIds = new Set(configNodes.map((c) => c.id));
    for (const n of allNodes) {
      if (cfgIds.has(n.id)) continue;
      for (const value of Object.values(n)) {
        if (typeof value === 'string' && cfgIds.has(value)) {
          counts.set(value, (counts.get(value) || 0) + 1);
        }
      }
    }
    return counts;
  }, [allNodes, configNodes]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[min(560px,92vw)] border border-[var(--wf-border-strong)] bg-[var(--wf-panel)] shadow-2xl rounded-[3px] overflow-hidden">
        <div className="flex items-center justify-between px-4 h-11 border-b border-[var(--wf-border)]">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--wf-text)]">
            <Sliders className="w-4 h-4 text-[var(--wf-terminal)]" />
            <span>Configuration Nodes</span>
            <span className="text-[11px] font-mono text-[var(--wf-text-subtle)]">
              ({configNodes.length})
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close configuration nodes"
            className="w-6 h-6 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="max-h-[400px] overflow-y-auto wf-scroll p-2">
          {configNodes.length === 0 ? (
            <div className="px-4 py-10 text-center text-[12px] text-[var(--wf-text-subtle)]">
              No configuration nodes in this workspace yet.
            </div>
          ) : (
            <div className="space-y-1">
              {configNodes.map((node) => {
                const used = usageCounts.get(node.id) || 0;
                return (
                  <div
                    key={node.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)]"
                  >
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-[var(--wf-text)] truncate">
                        {String(node.name || node.label || node.type)}
                      </div>
                      <div className="text-[10.5px] font-mono text-[var(--wf-text-subtle)] truncate">
                        {node.type} · {used} user{used === 1 ? '' : 's'} · {node.id.slice(0, 8)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onEdit(node.id);
                          onClose();
                        }}
                        title="Edit configuration node"
                        className="h-7 px-2 flex items-center gap-1 rounded-[2px] border border-[var(--wf-border)] text-[11px] font-medium text-[var(--wf-text)] hover:border-[var(--wf-terminal)] hover:text-[var(--wf-terminal)] transition-colors"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={!editable}
                        onClick={() => onDelete(node.id)}
                        title={editable ? 'Delete configuration node' : 'Press Stop to delete'}
                        className="w-7 h-7 flex items-center justify-center rounded-[2px] border border-[var(--wf-border)] text-[var(--wf-text-muted)] hover:border-red-500 hover:text-red-400 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface SettingsModalProps {
  theme: 'classic-dark' | 'graphite' | 'light' | 'dark-graphite';
  showParams: boolean;
  gridMode: 'lines' | 'dots' | 'empty';
  nodeStyle: NodeStyleName;
  onChangeTheme: (theme: 'classic-dark' | 'graphite' | 'light' | 'dark-graphite') => void;
  onToggleParams: () => void;
  onChangeGridMode: (mode: 'lines' | 'dots' | 'empty') => void;
  onChangeNodeStyle: (style: NodeStyleName) => void;
  onOpenPaletteMgr: () => void;
  onOpenShortcuts: () => void;
  onClose: () => void;
}

export function SettingsModal({
  theme,
  showParams,
  gridMode,
  nodeStyle,
  onChangeTheme,
  onToggleParams,
  onChangeGridMode,
  onChangeNodeStyle,
  onOpenPaletteMgr,
  onOpenShortcuts,
  onClose,
}: SettingsModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[min(460px,92vw)] border border-[var(--wf-border-strong)] bg-[var(--wf-panel)] shadow-2xl rounded-[3px] overflow-hidden">
        <div className="flex items-center justify-between px-4 h-11 border-b border-[var(--wf-border)]">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--wf-text)]">
            <Settings className="w-4 h-4 text-[var(--wf-terminal)]" />
            <span>User Settings</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-6 h-6 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--wf-text-muted)] mb-2">
              Appearance Theme
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'classic-dark', label: 'Classic dark' },
                  { id: 'graphite', label: 'Graphite' },
                  { id: 'light', label: 'Light' },
                  { id: 'dark-graphite', label: 'Dark Graphite' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTheme(opt.id)}
                  className={`h-8 rounded-[2px] border text-[12px] font-medium transition-colors ${
                    theme === opt.id
                      ? 'border-[var(--wf-terminal)] bg-[var(--wf-terminal)]/15 text-[var(--wf-terminal)]'
                      : 'border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[var(--wf-text)] hover:border-[var(--wf-border-strong)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--wf-text-muted)] mb-2">
              Canvas Grid
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'lines', label: 'Lines' },
                  { id: 'dots', label: 'Dots' },
                  { id: 'empty', label: 'Empty' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeGridMode(opt.id)}
                  className={`h-8 rounded-[2px] border text-[12px] font-medium transition-colors ${
                    gridMode === opt.id
                      ? 'border-[var(--wf-terminal)] bg-[var(--wf-terminal)]/15 text-[var(--wf-terminal)]'
                      : 'border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[var(--wf-text)] hover:border-[var(--wf-border-strong)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--wf-text-muted)] mb-2">
              Node Style
            </div>
            <div className="grid grid-cols-3 gap-2">
              {NODE_STYLES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={nodeStyle === opt.id}
                  onClick={() => onChangeNodeStyle(opt.id)}
                  className={`h-8 rounded-[2px] border text-[12px] font-medium transition-colors ${
                    nodeStyle === opt.id
                      ? 'border-[var(--wf-terminal)] bg-[var(--wf-terminal)]/15 text-[var(--wf-terminal)]'
                      : 'border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[var(--wf-text)] hover:border-[var(--wf-border-strong)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="text-[11px] text-[var(--wf-text-subtle)] mt-1.5">
              Applies when inline parameters are hidden
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <div>
              <div className="text-[12.5px] font-medium text-[var(--wf-text)]">Show inline parameters</div>
              <div className="text-[11px] text-[var(--wf-text-subtle)]">
                Display key node settings directly inside canvas blocks
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={showParams}
              onClick={onToggleParams}
              className={`relative w-8 h-4 rounded-[2px] transition-colors flex items-center shrink-0 ${
                showParams ? 'bg-[var(--wf-terminal)]' : 'bg-[var(--wf-border-strong)]'
              }`}
            >
              <span
                className={`w-3 h-3 rounded-[1px] bg-white shadow-xs transition-transform ${
                  showParams ? 'translate-x-[18px]' : 'translate-x-[2px]'
                }`}
              />
            </button>
          </div>

          <div className="pt-3 border-t border-[var(--wf-border)] flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPaletteMgr();
              }}
              className="h-8 px-3 flex items-center gap-1.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[12px] font-medium text-[var(--wf-text)] hover:border-[var(--wf-terminal)] transition-colors"
            >
              <Package className="w-3.5 h-3.5" />
              <span>Manage palette</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenShortcuts();
              }}
              className="h-8 px-3 flex items-center gap-1.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[12px] font-medium text-[var(--wf-text)] hover:border-[var(--wf-terminal)] transition-colors"
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span>Keyboard shortcuts</span>
            </button>
            <a
              href="/api/reference-manual"
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-3 flex items-center gap-1.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[12px] font-medium text-[var(--wf-text)] hover:border-[var(--wf-terminal)] hover:text-[var(--wf-terminal)] transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Reference Manual</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
