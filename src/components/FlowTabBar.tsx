import {
  Boxes,
  Copy,
  Download,
  Edit3,
  LayoutGrid,
  Plus,
  Power,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FlowNode } from '../types/flow';

interface FlowTabBarProps {
  tabs: FlowNode[];
  openSubflows?: FlowNode[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onAddTab: () => void;
  onRenameTab: (id: string, label: string) => void;
  onToggleTabDisabled: (id: string) => void;
  onDeleteTab: (id: string) => void;
  onDuplicateTab?: (id: string) => void;
  onExportTab?: (id: string) => void;
  onArrangeTab?: (id: string) => void;
  onCloseSubflow?: (id: string) => void;
  onEditSubflowProps?: (id: string) => void;
  onDeleteSubflow?: (id: string) => void;
  editable: boolean;
}

interface ContextMenuState {
  x: number;
  y: number;
  id: string;
  kind: 'tab' | 'subflow';
}

export function FlowTabBar({
  tabs,
  openSubflows = [],
  activeTabId,
  onSelectTab,
  onAddTab,
  onRenameTab,
  onToggleTabDisabled,
  onDeleteTab,
  onDuplicateTab,
  onExportTab,
  onArrangeTab,
  onCloseSubflow,
  onEditSubflowProps,
  onDeleteSubflow,
  editable,
}: FlowTabBarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!ctxMenu) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setCtxMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [ctxMenu]);

  const startRename = (tab: FlowNode) => {
    if (!editable) return;
    setEditingId(tab.id);
    setDraft(String(tab.type === 'subflow' ? tab.name || 'Subflow' : tab.label || tab.name || 'Flow'));
  };

  const commitRename = () => {
    if (editingId && draft.trim()) {
      onRenameTab(editingId, draft.trim());
    }
    setEditingId(null);
  };

  const openMenu = (e: React.MouseEvent, id: string, kind: 'tab' | 'subflow') => {
    e.preventDefault();
    e.stopPropagation();
    const clampedX = Math.min(e.clientX, window.innerWidth - 210);
    const clampedY = Math.min(e.clientY, window.innerHeight - 280);
    setCtxMenu({ x: clampedX, y: clampedY, id, kind });
  };

  const ctxTarget =
    ctxMenu?.kind === 'tab'
      ? tabs.find((t) => t.id === ctxMenu.id)
      : ctxMenu?.kind === 'subflow'
      ? openSubflows.find((s) => s.id === ctxMenu.id)
      : undefined;

  return (
    <div className="h-9 shrink-0 flex items-end gap-0 px-0 border-b border-[var(--wf-border)] bg-[var(--wf-panel)] overflow-x-auto wf-scroll select-none">
      {tabs.map((tab) => {
        const active = tab.id === activeTabId;
        const isEditing = editingId === tab.id;
        return (
          <div
            key={tab.id}
            onClick={() => onSelectTab(tab.id)}
            onDoubleClick={() => startRename(tab)}
            onContextMenu={(e) => openMenu(e, tab.id, 'tab')}
            className={`group flex items-center gap-2 h-9 px-4 text-[12px] font-medium cursor-pointer whitespace-nowrap shrink-0 border-r border-[var(--wf-border)] transition-colors ${
              active
                ? 'bg-[var(--wf-surface)] text-[var(--wf-text)] border-b-2 border-b-[var(--wf-terminal)]'
                : 'bg-[var(--wf-panel)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface-subtle)]'
            } ${tab.disabled ? 'opacity-50 line-through' : ''}`}
            title="Double-click to rename · Right-click for options"
          >
            {isEditing ? (
              <input
                type="text"
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') setEditingId(null);
                }}
                onClick={(e) => e.stopPropagation()}
                className="w-28 bg-transparent border-b border-[var(--wf-terminal)] focus:outline-none text-[12px] text-[var(--wf-text)]"
              />
            ) : (
              <span>{tab.label || tab.name || 'Flow'}</span>
            )}

            {editable && active && !isEditing && (
              <div className="flex items-center gap-1.5 opacity-60 group-hover:opacity-100">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleTabDisabled(tab.id);
                  }}
                  title={tab.disabled ? 'Enable flow tab' : 'Disable flow tab'}
                  className="text-[10px] font-mono hover:text-[var(--wf-terminal)]"
                >
                  {tab.disabled ? 'off' : 'on'}
                </button>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteTab(tab.id);
                    }}
                    title="Delete flow tab"
                    className="hover:text-red-500"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}

      {openSubflows.map((sf) => {
        const active = sf.id === activeTabId;
        const isEditing = editingId === sf.id;
        return (
          <div
            key={sf.id}
            onClick={() => onSelectTab(sf.id)}
            onDoubleClick={() => startRename(sf)}
            onContextMenu={(e) => openMenu(e, sf.id, 'subflow')}
            className={`group flex items-center gap-1.5 h-9 px-3.5 text-[12px] font-medium cursor-pointer whitespace-nowrap shrink-0 border-r border-[var(--wf-border)] transition-colors ${
              active
                ? 'bg-[var(--wf-surface)] text-[var(--wf-text)] border-b-2 border-b-[#DDAA99]'
                : 'bg-[var(--wf-panel)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface-subtle)]'
            }`}
            title="Subflow template tab · Right-click for options"
          >
            <Boxes className="w-3.5 h-3.5 text-[#DDAA99] shrink-0" />
            {isEditing ? (
              <input
                type="text"
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') setEditingId(null);
                }}
                onClick={(e) => e.stopPropagation()}
                className="w-28 bg-transparent border-b border-[var(--wf-terminal)] focus:outline-none text-[12px] text-[var(--wf-text)]"
              />
            ) : (
              <span>{sf.name || sf.label || 'Subflow'}</span>
            )}
            {onCloseSubflow && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseSubflow(sf.id);
                }}
                title="Close subflow tab"
                className="ml-0.5 p-0.5 rounded-[2px] opacity-60 hover:opacity-100 hover:bg-[var(--wf-surface)] hover:text-[var(--wf-text)]"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        );
      })}

      {editable && (
        <button
          type="button"
          onClick={onAddTab}
          title="Add new flow tab"
          className="flex items-center justify-center w-9 h-9 text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface-subtle)] border-r border-[var(--wf-border)] transition-colors shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Node-RED-style Right-Click Context Menu */}
      {ctxMenu && ctxTarget && (
        <div
          ref={menuRef}
          role="menu"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          className="fixed z-50 w-[195px] py-1 border border-[var(--wf-border-strong)] bg-[var(--wf-panel)] shadow-2xl rounded-[2px]"
        >
          {ctxMenu.kind === 'tab' ? (
            <>
              <button
                type="button"
                role="menuitem"
                disabled={!editable}
                onClick={() => {
                  startRename(ctxTarget);
                  setCtxMenu(null);
                }}
                className="w-full h-7 px-3 flex items-center gap-2 text-left text-[12px] text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Rename flow</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!editable}
                onClick={() => {
                  onAddTab();
                  setCtxMenu(null);
                }}
                className="w-full h-7 px-3 flex items-center gap-2 text-left text-[12px] text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add new flow</span>
              </button>
              {onDuplicateTab && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={!editable}
                  onClick={() => {
                    onDuplicateTab(ctxMenu.id);
                    setCtxMenu(null);
                  }}
                  className="w-full h-7 px-3 flex items-center gap-2 text-left text-[12px] text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Duplicate flow</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                disabled={!editable}
                onClick={() => {
                  onToggleTabDisabled(ctxMenu.id);
                  setCtxMenu(null);
                }}
                className="w-full h-7 px-3 flex items-center gap-2 text-left text-[12px] text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <Power className="w-3.5 h-3.5" />
                <span>{ctxTarget.disabled ? 'Enable flow' : 'Disable flow'}</span>
              </button>
              <div className="my-1 border-t border-[var(--wf-border)]" />
              {onArrangeTab && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={!editable}
                  onClick={() => {
                    onArrangeTab(ctxMenu.id);
                    setCtxMenu(null);
                  }}
                  className="w-full h-7 px-3 flex items-center gap-2 text-left text-[12px] text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Arrange nodes</span>
                </button>
              )}
              {onExportTab && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportTab(ctxMenu.id);
                    setCtxMenu(null);
                  }}
                  className="w-full h-7 px-3 flex items-center gap-2 text-left text-[12px] text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export flow</span>
                </button>
              )}
              <div className="my-1 border-t border-[var(--wf-border)]" />
              <button
                type="button"
                role="menuitem"
                disabled={!editable || tabs.length <= 1}
                onClick={() => {
                  onDeleteTab(ctxMenu.id);
                  setCtxMenu(null);
                }}
                className="w-full h-7 px-3 flex items-center gap-2 text-left text-[12px] text-red-400 hover:bg-red-500/15 disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete flow</span>
              </button>
            </>
          ) : (
            <>
              {onEditSubflowProps && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onEditSubflowProps(ctxMenu.id);
                    setCtxMenu(null);
                  }}
                  className="w-full h-7 px-3 flex items-center gap-2 text-left text-[12px] text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)]"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit properties</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                disabled={!editable}
                onClick={() => {
                  startRename(ctxTarget);
                  setCtxMenu(null);
                }}
                className="w-full h-7 px-3 flex items-center gap-2 text-left text-[12px] text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <Boxes className="w-3.5 h-3.5" />
                <span>Rename subflow</span>
              </button>
              {onCloseSubflow && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCloseSubflow(ctxMenu.id);
                    setCtxMenu(null);
                  }}
                  className="w-full h-7 px-3 flex items-center gap-2 text-left text-[12px] text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)]"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Close tab</span>
                </button>
              )}
              {onDeleteSubflow && (
                <>
                  <div className="my-1 border-t border-[var(--wf-border)]" />
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!editable}
                    onClick={() => {
                      onDeleteSubflow(ctxMenu.id);
                      setCtxMenu(null);
                    }}
                    className="w-full h-7 px-3 flex items-center gap-2 text-left text-[12px] text-red-400 hover:bg-red-500/15 disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete subflow</span>
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
