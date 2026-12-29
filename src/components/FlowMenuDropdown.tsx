import { Check, Menu } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FlowNode } from '../types/flow';

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export interface FlowMenuDropdownProps {
  editable: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  hasMultiSelection: boolean;
  showParams: boolean;
  gridMode: 'lines' | 'dots' | 'empty';
  view: 'editor' | 'dashboard' | 'dashboard-edit';
  rightPanel: 'properties' | 'debug' | 'traffic' | 'ai';
  tabs: FlowNode[];
  activeTabId: string;
  subflows: FlowNode[];
  activeGroups: FlowNode[];
  configNodeCount: number;
  onUndo: () => void;
  onRedo: () => void;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onSelectAll: () => void;
  onToggleParams: () => void;
  onSetGridMode: (mode: 'lines' | 'dots' | 'empty') => void;
  onZoom: (action: 'in' | 'out' | 'reset') => void;
  onChangeView: (view: 'editor' | 'dashboard' | 'dashboard-edit') => void;
  onChangeRightPanel: (panel: 'properties' | 'debug' | 'traffic' | 'ai') => void;
  onArrange: (forceAll: boolean, compact?: boolean) => void;
  onAlign: (mode: AlignMode) => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
  onOpenSearch: () => void;
  onOpenConfigNodes: () => void;
  onAddTab: () => void;
  onSelectTab: (id: string) => void;
  onToggleTabDisabled: (id: string) => void;
  onDeleteTab: (id: string) => void;
  onCreateSubflow: () => void;
  onGroupSelection: () => void;
  onUngroupSelection: () => void;
  onSelectGroup: (groupId: string) => void;
  onOpenPaletteMgr: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
}

type SubmenuKey = 'edit' | 'view' | 'arrange' | 'flows' | 'subflows' | 'groups' | null;

function SubCaret() {
  return (
    <span
      className="inline-block w-3 text-[9px] text-[var(--wf-text-muted)] shrink-0 leading-none"
      aria-hidden="true"
    >
      ◀
    </span>
  );
}

interface ItemRowProps {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
  onClick: () => void;
}

function MenuItemRow({ label, shortcut, disabled, checked, onClick }: ItemRowProps) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className="w-full h-[30px] px-3 flex items-center justify-between gap-4 text-left text-[12.5px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[var(--wf-text)] disabled:cursor-not-allowed transition-colors whitespace-nowrap"
    >
      <span className="flex items-center gap-2 min-w-0">
        <span className="w-3 flex items-center justify-center shrink-0">
          {checked ? <Check className="w-3 h-3 text-[var(--wf-terminal)]" /> : null}
        </span>
        <span className="truncate">{label}</span>
      </span>
      {shortcut ? (
        <span className="text-[11px] font-mono text-[var(--wf-text-subtle)] shrink-0">{shortcut}</span>
      ) : null}
    </button>
  );
}

export function FlowMenuDropdown(props: FlowMenuDropdownProps) {
  const [open, setOpen] = useState(false);
  const [submenu, setSubmenu] = useState<SubmenuKey>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const activeTab = props.tabs.find((t) => t.id === props.activeTabId);

  useEffect(() => {
    if (!open) {
      setSubmenu(null);
      return;
    }
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const run = (fn: () => void) => {
    setOpen(false);
    setSubmenu(null);
    fn();
  };

  const renderSubmenuRow = (
    key: Exclude<SubmenuKey, null>,
    label: string,
    panelContent: React.ReactNode,
  ) => {
    const isActive = submenu === key;
    return (
      <div
        className="relative"
        onMouseEnter={() => setSubmenu(key)}
        onMouseLeave={() => setSubmenu((curr) => (curr === key ? null : curr))}
      >
        <button
          type="button"
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={isActive}
          onClick={() => setSubmenu((curr) => (curr === key ? null : key))}
          className={`w-full h-[32px] px-3 flex items-center gap-2.5 text-left text-[13px] font-medium transition-colors whitespace-nowrap ${
            isActive
              ? 'bg-[var(--wf-terminal)]/15 text-[var(--wf-terminal)]'
              : 'text-[var(--wf-text)] hover:bg-[var(--wf-surface-subtle)]'
          }`}
        >
          <SubCaret />
          <span>{label}</span>
        </button>
        {isActive && (
          <div
            role="menu"
            className="absolute right-full top-[-1px] min-w-[225px] max-h-[70vh] overflow-y-auto wf-scroll py-1.5 border border-[var(--wf-border-strong)] bg-[var(--wf-panel)] shadow-2xl z-50"
          >
            {panelContent}
          </div>
        )}
      </div>
    );
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Open main menu"
        title="Menu"
        className={`h-8 w-8 flex items-center justify-center rounded-[3px] border transition-colors ${
          open
            ? 'bg-[var(--wf-surface)] border-[var(--wf-terminal)] text-[var(--wf-terminal)]'
            : 'bg-[var(--wf-surface-subtle)] border-[var(--wf-border-strong)] text-[var(--wf-text)] hover:border-[var(--wf-terminal)]'
        }`}
      >
        <Menu className="w-4 h-4 stroke-[2.2]" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="NodeSyntaX Menu"
          className="absolute right-0 top-[calc(100%+4px)] w-[250px] py-1.5 border border-[var(--wf-border-strong)] bg-[var(--wf-panel)] shadow-2xl z-50"
        >
          {renderSubmenuRow(
            'edit',
            'Edit',
            <>
              <MenuItemRow
                label="Undo"
                shortcut="ctrl-z"
                disabled={!props.editable || !props.canUndo}
                onClick={() => run(props.onUndo)}
              />
              <MenuItemRow
                label="Redo"
                shortcut="ctrl-y"
                disabled={!props.editable || !props.canRedo}
                onClick={() => run(props.onRedo)}
              />
              <div className="my-1 border-t border-[var(--wf-border)]" />
              <MenuItemRow
                label="Cut"
                shortcut="ctrl-x"
                disabled={!props.editable || !props.hasSelection}
                onClick={() => run(props.onCut)}
              />
              <MenuItemRow
                label="Copy"
                shortcut="ctrl-c"
                disabled={!props.hasSelection}
                onClick={() => run(props.onCopy)}
              />
              <MenuItemRow
                label="Paste"
                shortcut="ctrl-v"
                disabled={!props.editable}
                onClick={() => run(props.onPaste)}
              />
              <MenuItemRow
                label="Duplicate"
                shortcut="ctrl-j"
                disabled={!props.editable || !props.hasSelection}
                onClick={() => run(props.onDuplicate)}
              />
              <MenuItemRow
                label="Delete"
                shortcut="del"
                disabled={!props.editable || !props.hasSelection}
                onClick={() => run(props.onDelete)}
              />
              <div className="my-1 border-t border-[var(--wf-border)]" />
              <MenuItemRow
                label="Select all"
                shortcut="ctrl-a"
                onClick={() => run(props.onSelectAll)}
              />
            </>,
          )}

          {renderSubmenuRow(
            'view',
            'View',
            <>
              <MenuItemRow
                label="Show parameters"
                shortcut="ctrl-p"
                checked={props.showParams}
                onClick={() => run(props.onToggleParams)}
              />
              <MenuItemRow
                label="Line grid"
                checked={props.gridMode === 'lines'}
                onClick={() => run(() => props.onSetGridMode('lines'))}
              />
              <MenuItemRow
                label="Dot grid"
                checked={props.gridMode === 'dots'}
                onClick={() => run(() => props.onSetGridMode('dots'))}
              />
              <MenuItemRow
                label="Empty (no grid)"
                checked={props.gridMode === 'empty'}
                onClick={() => run(() => props.onSetGridMode('empty'))}
              />
              <div className="my-1 border-t border-[var(--wf-border)]" />
              <MenuItemRow
                label="Zoom in"
                shortcut="ctrl-+"
                onClick={() => run(() => props.onZoom('in'))}
              />
              <MenuItemRow
                label="Zoom out"
                shortcut="ctrl--"
                onClick={() => run(() => props.onZoom('out'))}
              />
              <MenuItemRow
                label="Zoom reset / fit"
                shortcut="ctrl-0"
                onClick={() => run(() => props.onZoom('reset'))}
              />
              <div className="my-1 border-t border-[var(--wf-border)]" />
              <MenuItemRow
                label="Flows workspace"
                checked={props.view === 'editor'}
                onClick={() => run(() => props.onChangeView('editor'))}
              />
              <MenuItemRow
                label="Dashboard"
                checked={props.view === 'dashboard'}
                onClick={() => run(() => props.onChangeView('dashboard'))}
              />
              <MenuItemRow
                label="Dashboard editor"
                checked={props.view === 'dashboard-edit'}
                onClick={() => run(() => props.onChangeView('dashboard-edit'))}
              />
              <div className="my-1 border-t border-[var(--wf-border)]" />
              <MenuItemRow
                label="Properties sidebar"
                checked={props.rightPanel === 'properties'}
                onClick={() => run(() => props.onChangeRightPanel('properties'))}
              />
              <MenuItemRow
                label="Debug sidebar"
                shortcut="ctrl-b"
                checked={props.rightPanel === 'debug'}
                onClick={() => run(() => props.onChangeRightPanel('debug'))}
              />
              <MenuItemRow
                label="Traffic sidebar"
                checked={props.rightPanel === 'traffic'}
                onClick={() => run(() => props.onChangeRightPanel('traffic'))}
              />
              <MenuItemRow
                label="AI assistant sidebar"
                checked={props.rightPanel === 'ai'}
                onClick={() => run(() => props.onChangeRightPanel('ai'))}
              />
            </>,
          )}

          {renderSubmenuRow(
            'arrange',
            'Arrange',
            <>
              <MenuItemRow
                label="Auto arrange selection"
                shortcut="ctrl-g"
                disabled={!props.editable}
                onClick={() => run(() => props.onArrange(false))}
              />
              <MenuItemRow
                label="Auto arrange all"
                shortcut="ctrl-⇧g"
                disabled={!props.editable}
                onClick={() => run(() => props.onArrange(true))}
              />
              <MenuItemRow
                label="Auto arrange compact"
                shortcut="ctrl-h"
                disabled={!props.editable}
                onClick={() => run(() => props.onArrange(false, true))}
              />
              <div className="my-1 border-t border-[var(--wf-border)]" />
              <MenuItemRow
                label="Align to left"
                disabled={!props.editable || !props.hasMultiSelection}
                onClick={() => run(() => props.onAlign('left'))}
              />
              <MenuItemRow
                label="Align to center"
                disabled={!props.editable || !props.hasMultiSelection}
                onClick={() => run(() => props.onAlign('center'))}
              />
              <MenuItemRow
                label="Align to right"
                disabled={!props.editable || !props.hasMultiSelection}
                onClick={() => run(() => props.onAlign('right'))}
              />
              <div className="my-1 border-t border-[var(--wf-border)]" />
              <MenuItemRow
                label="Align to top"
                disabled={!props.editable || !props.hasMultiSelection}
                onClick={() => run(() => props.onAlign('top'))}
              />
              <MenuItemRow
                label="Align to middle"
                disabled={!props.editable || !props.hasMultiSelection}
                onClick={() => run(() => props.onAlign('middle'))}
              />
              <MenuItemRow
                label="Align to bottom"
                disabled={!props.editable || !props.hasMultiSelection}
                onClick={() => run(() => props.onAlign('bottom'))}
              />
            </>,
          )}

          <div className="my-1.5 border-t border-[var(--wf-border)]" />

          <button
            type="button"
            role="menuitem"
            disabled={!props.editable}
            onMouseEnter={() => setSubmenu(null)}
            onClick={() => run(props.onOpenImport)}
            className="w-full h-[32px] pl-[34px] pr-3 flex items-center justify-between text-left text-[13px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
          >
            <span>Import</span>
            <span className="text-[11px] font-mono text-[var(--wf-text-subtle)]">ctrl-i</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onMouseEnter={() => setSubmenu(null)}
            onClick={() => run(props.onOpenExport)}
            className="w-full h-[32px] pl-[34px] pr-3 flex items-center justify-between text-left text-[13px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] transition-colors"
          >
            <span>Export</span>
            <span className="text-[11px] font-mono text-[var(--wf-text-subtle)]">ctrl-e</span>
          </button>

          <div className="my-1.5 border-t border-[var(--wf-border)]" />

          <button
            type="button"
            role="menuitem"
            onMouseEnter={() => setSubmenu(null)}
            onClick={() => run(props.onOpenSearch)}
            className="w-full h-[32px] pl-[34px] pr-3 flex items-center justify-between text-left text-[13px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] transition-colors"
          >
            <span>Search flows</span>
            <span className="text-[11px] font-mono text-[var(--wf-text-subtle)]">ctrl-f</span>
          </button>

          <div className="my-1.5 border-t border-[var(--wf-border)]" />

          <button
            type="button"
            role="menuitem"
            onMouseEnter={() => setSubmenu(null)}
            onClick={() => run(props.onOpenConfigNodes)}
            className="w-full h-[32px] pl-[34px] pr-3 flex items-center justify-between text-left text-[13px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] transition-colors"
          >
            <span>
              Configuration nodes
              {props.configNodeCount > 0 && (
                <span className="ml-1.5 text-[10px] font-mono text-[var(--wf-text-subtle)]">
                  ({props.configNodeCount})
                </span>
              )}
            </span>
            <span className="text-[11px] font-mono text-[var(--wf-text-subtle)]">ctrl-g c</span>
          </button>

          {renderSubmenuRow(
            'flows',
            'Flows',
            <>
              <MenuItemRow
                label="Add"
                disabled={!props.editable}
                onClick={() => run(props.onAddTab)}
              />
              <MenuItemRow
                label={activeTab?.disabled ? 'Enable current flow' : 'Disable current flow'}
                disabled={!props.editable || !activeTab}
                onClick={() => activeTab && run(() => props.onToggleTabDisabled(activeTab.id))}
              />
              <MenuItemRow
                label="Delete current flow"
                disabled={!props.editable || props.tabs.length <= 1 || !activeTab}
                onClick={() => activeTab && run(() => props.onDeleteTab(activeTab.id))}
              />
              <div className="my-1 border-t border-[var(--wf-border)]" />
              {props.tabs.map((tab) => (
                <MenuItemRow
                  key={tab.id}
                  label={`${tab.label || tab.name || 'Flow'}${tab.disabled ? ' (disabled)' : ''}`}
                  checked={tab.id === props.activeTabId}
                  onClick={() => run(() => props.onSelectTab(tab.id))}
                />
              ))}
            </>,
          )}

          {renderSubmenuRow(
            'subflows',
            'Subflows',
            <>
              <MenuItemRow
                label="Create subflow"
                disabled={!props.editable}
                onClick={() => run(props.onCreateSubflow)}
              />
              <div className="my-1 border-t border-[var(--wf-border)]" />
              {props.subflows.length === 0 ? (
                <div className="px-3 py-1.5 text-[11.5px] text-[var(--wf-text-subtle)] italic">
                  No subflows defined
                </div>
              ) : (
                props.subflows.map((sf) => (
                  <MenuItemRow
                    key={sf.id}
                    label={String(sf.name || sf.label || sf.id.slice(0, 8))}
                    onClick={() => run(() => props.onSelectTab(sf.id))}
                  />
                ))
              )}
            </>,
          )}

          {renderSubmenuRow(
            'groups',
            'Groups',
            <>
              <MenuItemRow
                label="Group selection"
                disabled={!props.editable || !props.hasSelection}
                onClick={() => run(props.onGroupSelection)}
              />
              <MenuItemRow
                label="Ungroup selection"
                disabled={!props.editable || !props.hasSelection}
                onClick={() => run(props.onUngroupSelection)}
              />
              <div className="my-1 border-t border-[var(--wf-border)]" />
              {props.activeGroups.length === 0 ? (
                <div className="px-3 py-1.5 text-[11.5px] text-[var(--wf-text-subtle)] italic">
                  No groups on this flow
                </div>
              ) : (
                props.activeGroups.map((grp) => (
                  <MenuItemRow
                    key={grp.id}
                    label={String(grp.name || `Group ${grp.id.slice(0, 6)}`)}
                    onClick={() => run(() => props.onSelectGroup(grp.id))}
                  />
                ))
              )}
            </>,
          )}

          <div className="my-1.5 border-t border-[var(--wf-border)]" />

          <button
            type="button"
            role="menuitem"
            onMouseEnter={() => setSubmenu(null)}
            onClick={() => run(props.onOpenPaletteMgr)}
            className="w-full h-[32px] pl-[34px] pr-3 flex items-center justify-between text-left text-[13px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] transition-colors"
          >
            <span>Manage palette</span>
            <span className="text-[11px] font-mono text-[var(--wf-text-subtle)]">alt-⇧p</span>
          </button>

          <div className="my-1.5 border-t border-[var(--wf-border)]" />

          <button
            type="button"
            role="menuitem"
            onMouseEnter={() => setSubmenu(null)}
            onClick={() => run(props.onOpenSettings)}
            className="w-full h-[32px] pl-[34px] pr-3 flex items-center justify-between text-left text-[13px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] transition-colors"
          >
            <span>Settings</span>
            <span className="text-[11px] font-mono text-[var(--wf-text-subtle)]">ctrl-,</span>
          </button>
          <a
            role="menuitem"
            href="/api/reference-manual"
            target="_blank"
            rel="noopener noreferrer"
            onMouseEnter={() => setSubmenu(null)}
            className="w-full h-[32px] pl-[34px] pr-3 flex items-center text-[13px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] transition-colors"
          >
            Reference Manual
          </a>

          <div className="my-1.5 border-t border-[var(--wf-border)]" />

          <button
            type="button"
            role="menuitem"
            onMouseEnter={() => setSubmenu(null)}
            onClick={() => run(props.onOpenShortcuts)}
            className="w-full h-[32px] pl-[34px] pr-3 flex items-center justify-between text-left text-[13px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] transition-colors"
          >
            <span>Keyboard shortcuts</span>
            <span className="text-[11px] font-mono text-[var(--wf-text-subtle)]">⇧?</span>
          </button>
        </div>
      )}
    </div>
  );
}
