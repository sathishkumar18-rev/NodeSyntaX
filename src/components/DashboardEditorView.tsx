import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bell,
  Calendar,
  ChevronDown,
  CircleDot,
  Code2,
  Eye,
  EyeOff,
  FileText,
  Film,
  Gauge,
  GripVertical,
  Hash,
  Heading,
  Image as ImageIcon,
  LayoutGrid,
  Minus,
  MousePointerClick,
  Palette,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  StickyNote,
  Table2,
  TextCursorInput,
  ToggleLeft,
  Trash2,
  Type,
  Upload,
  Variable,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { ACCEPTED_MEDIA_FILES, uploadMediaFile } from '../utils/media';
import type {
  ContextSnapshot,
  DashboardElementConfig,
  DashboardElementType,
  DashboardLayoutConfig,
  DashboardLayoutGroupConfig,
  DashboardLayoutWidgetConfig,
  DashboardWidgetState,
  FlowNode,
} from '../types/flow';
import { CodeEditor } from './CodeEditor';
import {
  COL_SPAN_CLASS,
  DASHBOARD_ELEMENT_CATALOG,
  GAP_CLASS,
  GRID_COLS_CLASS,
  MAX_WIDTH_CLASS,
  createDefaultLayout,
  createElementConfig,
  flattenContextKeys,
  getElementCatalogItem,
  mergeWidgetsIntoLayout,
  resolveDashboardGroups,
  type ResolvedDashboardItem,
} from '../utils/dashboardLayout';

interface DashboardEditorViewProps {
  widgets: DashboardWidgetState[];
  layout: DashboardLayoutConfig;
  context: ContextSnapshot;
  flows: FlowNode[];
  onChangeLayout: (next: DashboardLayoutConfig) => void;
  onSaveLayout: (next: DashboardLayoutConfig) => Promise<void>;
  onPreviewDashboard: () => void;
  saving?: boolean;
  dirty?: boolean;
}

type DragPayload =
  | { kind: 'new'; elementType: DashboardElementType }
  | { kind: 'move'; itemKind: 'widget' | 'element'; id: string };

const ELEMENT_ICONS: Record<DashboardElementType, ReactNode> = {
  gauge: <Gauge className="w-3.5 h-3.5" />,
  metric: <Hash className="w-3.5 h-3.5" />,
  chart: <Activity className="w-3.5 h-3.5" />,
  progress: <SlidersHorizontal className="w-3.5 h-3.5" />,
  led: <CircleDot className="w-3.5 h-3.5" />,
  text: <Type className="w-3.5 h-3.5" />,
  table: <Table2 className="w-3.5 h-3.5" />,
  notification: <Bell className="w-3.5 h-3.5" />,
  button: <MousePointerClick className="w-3.5 h-3.5" />,
  buttongroup: <LayoutGrid className="w-3.5 h-3.5" />,
  switch: <ToggleLeft className="w-3.5 h-3.5" />,
  slider: <SlidersHorizontal className="w-3.5 h-3.5" />,
  numeric: <Hash className="w-3.5 h-3.5" />,
  dropdown: <ChevronDown className="w-3.5 h-3.5" />,
  input: <TextCursorInput className="w-3.5 h-3.5" />,
  form: <FileText className="w-3.5 h-3.5" />,
  date: <Calendar className="w-3.5 h-3.5" />,
  color: <Palette className="w-3.5 h-3.5" />,
  heading: <Heading className="w-3.5 h-3.5" />,
  note: <StickyNote className="w-3.5 h-3.5" />,
  divider: <Minus className="w-3.5 h-3.5" />,
  image: <ImageIcon className="w-3.5 h-3.5" />,
  media: <Film className="w-3.5 h-3.5" />,
  template: <Code2 className="w-3.5 h-3.5" />,
};

const PALETTE_CATEGORIES: Array<
  'Data & Monitoring' | 'Controls & Inputs' | 'Layout & Content'
> = ['Data & Monitoring', 'Controls & Inputs', 'Layout & Content'];

function bindingLabel(el: DashboardElementConfig, tabs: FlowNode[], widgets: DashboardWidgetState[]): string | null {
  const b = el.binding;
  if (!b || b.source === 'none' || !b.key) return null;
  if (b.source === 'global') return `global.${b.key}`;
  if (b.source === 'flow') {
    const tab = tabs.find((t) => t.id === b.flowId);
    return `flow(${tab?.label || 'tab'}).${b.key}`;
  }
  if (b.source === 'widget') {
    const w = widgets.find((item) => item.nodeId === b.key);
    return `widget:${w?.label || b.key}`;
  }
  return null;
}

export function DashboardEditorView({
  widgets,
  layout,
  context,
  flows,
  onChangeLayout,
  onSaveLayout,
  onPreviewDashboard,
  saving = false,
  dirty = false,
}: DashboardEditorViewProps) {
  const [sidebarTab, setSidebarTab] = useState<'elements' | 'layout'>('elements');
  const [selectedItem, setSelectedItem] = useState<{ kind: 'widget' | 'element'; id: string } | null>(
    null,
  );
  const [newGroupName, setNewGroupName] = useState('');
  const [dragPayload, setDragPayload] = useState<DragPayload | null>(null);
  const [dropGroupId, setDropGroupId] = useState<string | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaUploadErr, setMediaUploadErr] = useState<string | null>(null);

  const tabs = useMemo(() => flows.filter((n) => n.type === 'tab'), [flows]);
  const triggerableNodes = useMemo(
    () =>
      flows.filter(
        (n) =>
          n.type !== 'tab' &&
          n.type !== 'subflow' &&
          n.type !== 'group' &&
          n.type !== 'comment' &&
          !n.d,
      ),
    [flows],
  );

  const globalKeys = useMemo(() => flattenContextKeys(context.global), [context.global]);

  const merged = useMemo(() => mergeWidgetsIntoLayout(layout, widgets), [layout, widgets]);
  const elements = merged.elements || [];

  const { groups, hiddenItems } = useMemo(
    () => resolveDashboardGroups(merged, widgets, false),
    [merged, widgets],
  );

  const selectedWidget =
    selectedItem?.kind === 'widget'
      ? widgets.find((w) => w.nodeId === selectedItem.id)
      : undefined;
  const selectedWidgetCfg: DashboardLayoutWidgetConfig | undefined =
    selectedItem?.kind === 'widget' ? merged.widgets[selectedItem.id] : undefined;
  const selectedElement =
    selectedItem?.kind === 'element'
      ? elements.find((el) => el.id === selectedItem.id)
      : undefined;

  const flowKeysForSelected = useMemo(() => {
    const flowId = selectedElement?.binding?.flowId || tabs[0]?.id;
    return flowId ? flattenContextKeys(context.flow[flowId]) : [];
  }, [context.flow, selectedElement?.binding?.flowId, tabs]);

  const writeFlowKeysForSelected = useMemo(() => {
    const flowId = selectedElement?.action?.writeFlowId || tabs[0]?.id;
    return flowId ? flattenContextKeys(context.flow[flowId]) : [];
  }, [context.flow, selectedElement?.action?.writeFlowId, tabs]);

  const ensureAtLeastOneGroup = (current: DashboardLayoutConfig): { next: DashboardLayoutConfig; groupId: string } => {
    if (current.groups.length > 0) {
      return { next: current, groupId: current.groups[0].id };
    }
    const created: DashboardLayoutGroupConfig = {
      id: `grp_${Date.now()}`,
      title: 'Dashboard',
      order: 0,
      columns: current.defaultColumns || 3,
      collapsed: false,
    };
    return {
      next: { ...current, groups: [created] },
      groupId: created.id,
    };
  };

  const updateWidgetCfg = (nodeId: string, patch: Partial<DashboardLayoutWidgetConfig>) => {
    const existing = merged.widgets[nodeId] || {
      nodeId,
      groupId: merged.groups[0]?.id,
      colSpan: 1,
      rowHeight: 'normal' as const,
      hidden: false,
      order: 0,
    };
    onChangeLayout({
      ...merged,
      widgets: {
        ...merged.widgets,
        [nodeId]: { ...existing, ...patch, nodeId },
      },
    });
  };

  const updateElement = (id: string, patch: Partial<DashboardElementConfig>) => {
    onChangeLayout({
      ...merged,
      elements: elements.map((el) => (el.id === id ? { ...el, ...patch, id } : el)),
    });
  };

  const updateElementBinding = (
    id: string,
    patch: Partial<NonNullable<DashboardElementConfig['binding']>>,
  ) => {
    onChangeLayout({
      ...merged,
      elements: elements.map((el) =>
        el.id === id
          ? {
              ...el,
              binding: {
                source: el.binding?.source || 'none',
                ...el.binding,
                ...patch,
              },
            }
          : el,
      ),
    });
  };

  const updateElementAction = (
    id: string,
    patch: Partial<NonNullable<DashboardElementConfig['action']>>,
  ) => {
    onChangeLayout({
      ...merged,
      elements: elements.map((el) =>
        el.id === id
          ? {
              ...el,
              action: {
                writeTarget: el.action?.writeTarget || 'none',
                ...el.action,
                ...patch,
              },
            }
          : el,
      ),
    });
  };

  const updateElementProps = (
    id: string,
    patch: Partial<NonNullable<DashboardElementConfig['props']>>,
  ) => {
    onChangeLayout({
      ...merged,
      elements: elements.map((el) =>
        el.id === id ? { ...el, props: { ...el.props, ...patch } } : el,
      ),
    });
  };

  const handleDeleteElement = (id: string) => {
    onChangeLayout({
      ...merged,
      elements: elements.filter((el) => el.id !== id),
    });
    if (selectedItem?.kind === 'element' && selectedItem.id === id) {
      setSelectedItem(null);
    }
  };

  const handleAddElement = (type: DashboardElementType, targetGroupId?: string, insertBeforeId?: string) => {
    const ensured = ensureAtLeastOneGroup(merged);
    const base = ensured.next;
    const gid =
      targetGroupId && base.groups.some((g) => g.id === targetGroupId)
        ? targetGroupId
        : ensured.groupId;

    const currentGroupItems = (groups.find((g) => g.group.id === gid)?.items || []).map((i) => ({
      kind: i.kind,
      id: i.id,
    }));
    const newEl = createElementConfig(type, gid, currentGroupItems.length);
    const orderedIds = [...currentGroupItems];
    const insertAt = insertBeforeId ? orderedIds.findIndex((i) => i.id === insertBeforeId) : -1;
    if (insertAt >= 0) {
      orderedIds.splice(insertAt, 0, { kind: 'element', id: newEl.id });
    } else {
      orderedIds.push({ kind: 'element', id: newEl.id });
    }

    const nextWidgets = { ...base.widgets };
    const nextElements = [...(base.elements || []), newEl].map((el) => {
      const idx = orderedIds.findIndex((i) => i.kind === 'element' && i.id === el.id);
      return idx >= 0 ? { ...el, groupId: gid, order: idx } : el;
    });

    orderedIds.forEach((entry, idx) => {
      if (entry.kind === 'widget' && nextWidgets[entry.id]) {
        nextWidgets[entry.id] = { ...nextWidgets[entry.id], groupId: gid, order: idx };
      }
    });

    onChangeLayout({
      ...base,
      widgets: nextWidgets,
      elements: nextElements,
    });
    setSelectedItem({ kind: 'element', id: newEl.id });
  };

  const handleAddGroup = () => {
    const title = newGroupName.trim() || `Section ${merged.groups.length + 1}`;
    const newGroup: DashboardLayoutGroupConfig = {
      id: `grp_${Date.now()}`,
      title,
      order: merged.groups.length,
      columns: merged.defaultColumns || 3,
      collapsed: false,
    };
    onChangeLayout({
      ...merged,
      groups: [...merged.groups, newGroup],
    });
    setNewGroupName('');
  };

  const handleUpdateGroup = (groupId: string, patch: Partial<DashboardLayoutGroupConfig>) => {
    onChangeLayout({
      ...merged,
      groups: merged.groups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)),
    });
  };

  const handleMoveGroup = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= merged.groups.length) return;
    const copy = [...merged.groups];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    onChangeLayout({
      ...merged,
      groups: copy.map((g, i) => ({ ...g, order: i })),
    });
  };

  const handleDeleteGroup = (groupId: string) => {
    if (merged.groups.length <= 1) return;
    const remaining = merged.groups.filter((g) => g.id !== groupId);
    const fallbackGroupId = remaining[0].id;
    const nextWidgets = { ...merged.widgets };
    for (const [id, cfg] of Object.entries(nextWidgets)) {
      if (cfg.groupId === groupId) {
        nextWidgets[id] = { ...cfg, groupId: fallbackGroupId };
      }
    }
    const nextElements = elements.map((el) =>
      el.groupId === groupId ? { ...el, groupId: fallbackGroupId } : el,
    );
    onChangeLayout({
      ...merged,
      groups: remaining.map((g, i) => ({ ...g, order: i })),
      widgets: nextWidgets,
      elements: nextElements,
    });
  };

  const applyOrderForGroup = (
    targetGroupId: string,
    orderedEntries: Array<{ kind: 'widget' | 'element'; id: string }>,
  ) => {
    const nextWidgets = { ...merged.widgets };
    const nextElements = elements.map((el) => ({ ...el }));

    orderedEntries.forEach((entry, idx) => {
      if (entry.kind === 'widget') {
        const existing = nextWidgets[entry.id] || {
          nodeId: entry.id,
          colSpan: 1,
          rowHeight: 'normal' as const,
          hidden: false,
          order: idx,
        };
        nextWidgets[entry.id] = { ...existing, groupId: targetGroupId, order: idx };
      } else {
        const found = nextElements.find((el) => el.id === entry.id);
        if (found) {
          found.groupId = targetGroupId;
          found.order = idx;
        }
      }
    });

    onChangeLayout({
      ...merged,
      widgets: nextWidgets,
      elements: nextElements,
    });
  };

  const handleDropOnGroup = (targetGroupId: string, targetItemId?: string) => {
    if (!dragPayload) return;
    if (dragPayload.kind === 'new') {
      handleAddElement(dragPayload.elementType, targetGroupId, targetItemId);
    } else {
      const current = (groups.find((g) => g.group.id === targetGroupId)?.items || [])
        .map((i) => ({ kind: i.kind, id: i.id }))
        .filter((i) => !(i.kind === dragPayload.itemKind && i.id === dragPayload.id));

      const insertAt = targetItemId ? current.findIndex((i) => i.id === targetItemId) : -1;
      const movedEntry = { kind: dragPayload.itemKind, id: dragPayload.id };
      if (insertAt >= 0) current.splice(insertAt, 0, movedEntry);
      else current.push(movedEntry);
      applyOrderForGroup(targetGroupId, current);
    }
    setDragPayload(null);
    setDropGroupId(null);
  };

  const handleMoveItemInGroup = (groupId: string, itemId: string, dir: -1 | 1) => {
    const entries = (groups.find((g) => g.group.id === groupId)?.items || []).map((i) => ({
      kind: i.kind,
      id: i.id,
    }));
    const idx = entries.findIndex((i) => i.id === itemId);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= entries.length) return;
    const [moved] = entries.splice(idx, 1);
    entries.splice(nextIdx, 0, moved);
    applyOrderForGroup(groupId, entries);
  };

  const selectedMeta = selectedElement ? getElementCatalogItem(selectedElement.type) : null;

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden bg-[var(--wf-bg)]">
      {/* Left Sidebar: Elements Palette | Layout & Groups */}
      <aside className="w-[288px] shrink-0 flex flex-col border-r border-[var(--wf-border)] bg-[var(--wf-panel)] overflow-hidden">
        <div className="h-9 shrink-0 grid grid-cols-2 border-b border-[var(--wf-border)]">
          <button
            type="button"
            onClick={() => setSidebarTab('elements')}
            className={`text-[11.5px] font-medium border-b-2 transition-colors ${
              sidebarTab === 'elements'
                ? 'border-[var(--wf-terminal)] text-[var(--wf-text)] bg-[var(--wf-surface-subtle)]'
                : 'border-transparent text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
            }`}
          >
            Elements
          </button>
          <button
            type="button"
            onClick={() => setSidebarTab('layout')}
            className={`text-[11.5px] font-medium border-b-2 transition-colors ${
              sidebarTab === 'layout'
                ? 'border-[var(--wf-terminal)] text-[var(--wf-text)] bg-[var(--wf-surface-subtle)]'
                : 'border-transparent text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
            }`}
          >
            Layout &amp; Groups
          </button>
        </div>

        <div className="flex-1 overflow-y-auto wf-scroll p-3 space-y-4">
          {sidebarTab === 'elements' ? (
            <>
              <p className="text-[11px] text-[var(--wf-text-muted)] leading-relaxed">
                Drag any widget or element into a group, or click <strong className="text-[var(--wf-text)]">+</strong> to add. Bind variables in the right panel.
              </p>
              {PALETTE_CATEGORIES.map((category) => (
                <div key={category} className="space-y-1.5">
                  <h3 className="text-[10px] font-mono uppercase text-[var(--wf-text-subtle)] tracking-wide">
                    {category}
                  </h3>
                  <div className="space-y-1">
                    {DASHBOARD_ELEMENT_CATALOG.filter((item) => item.category === category).map(
                      (item) => (
                        <div
                          key={item.type}
                          draggable
                          onDragStart={() =>
                            setDragPayload({ kind: 'new', elementType: item.type })
                          }
                          onDragEnd={() => {
                            setDragPayload(null);
                            setDropGroupId(null);
                          }}
                          className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] hover:border-[var(--wf-terminal)] cursor-grab active:cursor-grabbing transition-colors"
                          title={item.description}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[var(--wf-terminal)] shrink-0">
                              {ELEMENT_ICONS[item.type]}
                            </span>
                            <div className="min-w-0">
                              <div className="text-[11.5px] font-medium text-[var(--wf-text)] truncate">
                                {item.label}
                              </div>
                              <div className="text-[10px] text-[var(--wf-text-subtle)] truncate">
                                {item.description}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAddElement(item.type)}
                            className="shrink-0 w-6 h-6 flex items-center justify-center rounded-[2px] border border-[var(--wf-border)] hover:border-[var(--wf-terminal)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]"
                            title={`Add ${item.label}`}
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      ),
                    )}
                  </div>
                </div>
              ))}
            </>
          ) : (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-[11px] font-mono uppercase text-[var(--wf-text-subtle)]">
                    Dashboard Settings
                  </h2>
                  {dirty && <span className="text-[10px] font-mono text-amber-400">unsaved</span>}
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] text-[var(--wf-text-muted)]">Title</label>
                  <input
                    type="text"
                    value={merged.title}
                    placeholder="e.g. Line 1 Monitoring"
                    onChange={(e) => onChangeLayout({ ...merged, title: e.target.value })}
                    className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] text-[var(--wf-text-muted)]">Subtitle</label>
                  <input
                    type="text"
                    value={merged.subtitle || ''}
                    placeholder="Optional description"
                    onChange={(e) => onChangeLayout({ ...merged, subtitle: e.target.value })}
                    className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="block text-[10.5px] text-[var(--wf-text-muted)]">Width</label>
                    <select
                      value={merged.maxWidth}
                      onChange={(e) =>
                        onChangeLayout({
                          ...merged,
                          maxWidth: e.target.value as DashboardLayoutConfig['maxWidth'],
                        })
                      }
                      className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    >
                      <option value="standard">Standard</option>
                      <option value="wide">Wide</option>
                      <option value="full">Full width</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10.5px] text-[var(--wf-text-muted)]">Spacing</label>
                    <select
                      value={merged.gap}
                      onChange={(e) =>
                        onChangeLayout({
                          ...merged,
                          gap: e.target.value as DashboardLayoutConfig['gap'],
                        })
                      }
                      className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    >
                      <option value="tight">Tight</option>
                      <option value="normal">Normal</option>
                      <option value="loose">Loose</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] text-[var(--wf-text-muted)]">
                    Default Columns
                  </label>
                  <div className="grid grid-cols-4 gap-1">
                    {([1, 2, 3, 4] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => onChangeLayout({ ...merged, defaultColumns: n })}
                        className={`h-7 rounded-[2px] text-[11px] font-mono border ${
                          merged.defaultColumns === n
                            ? 'border-[var(--wf-terminal)] bg-[var(--wf-surface)] text-[var(--wf-text)]'
                            : 'border-[var(--wf-border)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-[var(--wf-text)] pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={merged.showTimestamps}
                    onChange={(e) =>
                      onChangeLayout({ ...merged, showTimestamps: e.target.checked })
                    }
                    className="accent-[var(--wf-terminal)]"
                  />
                  <span>Show updated timestamps</span>
                </label>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--wf-border)]">
                <h2 className="text-[11px] font-mono uppercase text-[var(--wf-text-subtle)]">
                  Groups ({merged.groups.length})
                </h2>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddGroup()}
                    placeholder="New group name"
                    className="flex-1 min-w-0 h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                  />
                  <button
                    type="button"
                    onClick={handleAddGroup}
                    className="h-8 px-2.5 rounded-[2px] bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] text-white flex items-center justify-center"
                    title="Add group"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-1.5">
                  {merged.groups.map((g, idx) => (
                    <div
                      key={g.id}
                      className="p-2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] space-y-1.5"
                    >
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={g.title}
                          onChange={(e) => handleUpdateGroup(g.id, { title: e.target.value })}
                          className="flex-1 min-w-0 h-6 px-1.5 text-[11.5px] font-medium rounded-[2px] border border-transparent hover:border-[var(--wf-border)] focus:border-[var(--wf-terminal)] bg-transparent text-[var(--wf-text)] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveGroup(idx, -1)}
                          className="p-0.5 text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] disabled:opacity-30"
                          title="Move up"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === merged.groups.length - 1}
                          onClick={() => handleMoveGroup(idx, 1)}
                          className="p-0.5 text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] disabled:opacity-30"
                          title="Move down"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={merged.groups.length <= 1}
                          onClick={() => handleDeleteGroup(g.id)}
                          className="p-0.5 text-[var(--wf-text-muted)] hover:text-red-400 disabled:opacity-30"
                          title="Delete group"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between text-[10.5px] text-[var(--wf-text-subtle)]">
                        <div className="flex items-center gap-1">
                          <span>Cols:</span>
                          <select
                            value={g.columns || merged.defaultColumns}
                            onChange={(e) =>
                              handleUpdateGroup(g.id, {
                                columns: Number(e.target.value) as 1 | 2 | 3 | 4,
                              })
                            }
                            className="h-5 px-1 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                          >
                            <option value={1}>1</option>
                            <option value={2}>2</option>
                            <option value={3}>3</option>
                            <option value={4}>4</option>
                          </select>
                        </div>
                        <label className="flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(g.collapsed)}
                            onChange={(e) =>
                              handleUpdateGroup(g.id, { collapsed: e.target.checked })
                            }
                            className="accent-[var(--wf-terminal)]"
                          />
                          <span>Hide group</span>
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {hiddenItems.length > 0 && (
                <div className="space-y-1.5 pt-3 border-t border-[var(--wf-border)]">
                  <h2 className="text-[11px] font-mono uppercase text-[var(--wf-text-subtle)]">
                    Hidden Items ({hiddenItems.length})
                  </h2>
                  {hiddenItems.map((item) => {
                    const label =
                      item.kind === 'widget'
                        ? item.cfg.title?.trim() || item.widget.label
                        : item.element.title || item.element.type;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-xs"
                      >
                        <span className="truncate text-[var(--wf-text-muted)]">{label}</span>
                        <button
                          type="button"
                          onClick={() =>
                            item.kind === 'widget'
                              ? updateWidgetCfg(item.id, { hidden: false })
                              : updateElement(item.id, { hidden: false })
                          }
                          className="text-[var(--wf-terminal)] hover:underline text-[10.5px] flex items-center gap-1 shrink-0"
                        >
                          <Eye className="w-3 h-3" />
                          Show
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom Sticky Actions */}
        <div className="p-3 border-t border-[var(--wf-border)] space-y-2 shrink-0 bg-[var(--wf-panel)]">
          <button
            type="button"
            disabled={saving}
            onClick={() => void onSaveLayout(merged)}
            className="w-full h-8 flex items-center justify-center gap-1.5 rounded-[2px] bg-[var(--wf-terminal)] text-[#04140b] text-xs font-semibold hover:brightness-110 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : dirty ? 'Save Layout*' : 'Save Layout'}
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onPreviewDashboard}
              className="flex-1 h-7 inline-flex items-center justify-center gap-1 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[11px] text-[var(--wf-text)] hover:border-[var(--wf-border-strong)]"
            >
              <ArrowLeft className="w-3 h-3" />
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeLayout(createDefaultLayout(widgets));
                setSelectedItem(null);
              }}
              className="flex-1 h-7 inline-flex items-center justify-center gap-1 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[11px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        </div>
      </aside>

      {/* Center Canvas: Drag-and-Drop Grid */}
      <main className="flex-1 overflow-y-auto wf-scroll p-6">
        <div className={`${MAX_WIDTH_CLASS[merged.maxWidth || 'wide']} mx-auto space-y-6`}>
          <div className="flex items-center justify-between gap-4 border-b border-[var(--wf-border)] pb-3">
            <div>
              <h1 className="text-base font-semibold text-[var(--wf-text)]">
                {merged.title || 'Edit Dashboard Layout'}
              </h1>
              <p className="text-xs text-[var(--wf-text-muted)] mt-0.5">
                {merged.subtitle ||
                  'Drag elements from the left palette into any group. Click a card to bind variables and customize appearance.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onPreviewDashboard}
              className="shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] hover:border-[var(--wf-terminal)] text-xs font-medium text-[var(--wf-text)]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Dashboard
            </button>
          </div>

          {groups.length === 0 ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDropGroupId('__empty__');
              }}
              onDragLeave={() => setDropGroupId(null)}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOnGroup('');
              }}
              className={`p-10 rounded-lg border border-dashed text-center space-y-3 transition-colors ${
                dropGroupId === '__empty__'
                  ? 'border-[var(--wf-terminal)] bg-[var(--wf-surface-subtle)]'
                  : 'border-[var(--wf-border-strong)]'
              }`}
            >
              <p className="text-xs text-[var(--wf-text-muted)]">
                Drop any widget or element here to automatically create your first dashboard group, or create one below.
              </p>
              <button
                type="button"
                onClick={handleAddGroup}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[2px] bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] text-white text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" />
                Create Group
              </button>
            </div>
          ) : (
            groups.map(({ group, items }) => {
              const cols = group.columns || merged.defaultColumns || 3;
              const isDropTarget = dropGroupId === group.id;
              return (
                <section
                  key={group.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dropGroupId !== group.id) setDropGroupId(group.id);
                  }}
                  onDragLeave={() => setDropGroupId(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDropOnGroup(group.id);
                  }}
                  className={`p-4 rounded-lg border border-dashed transition-colors space-y-3 ${
                    isDropTarget
                      ? 'border-[var(--wf-terminal)] bg-[var(--wf-surface-subtle)]'
                      : 'border-[var(--wf-border-strong)] bg-transparent'
                  } ${group.collapsed ? 'opacity-55' : ''}`}
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[var(--wf-text)]">
                      {group.title}
                      {group.collapsed && (
                        <span className="ml-2 text-[10px] font-mono uppercase text-[var(--wf-text-subtle)]">
                          hidden
                        </span>
                      )}
                    </h2>
                    <span className="text-[10.5px] font-mono text-[var(--wf-text-subtle)]">
                      {cols} col grid · {items.length} item{items.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  {items.length === 0 ? (
                    <div className="py-8 text-center text-[11px] font-mono text-[var(--wf-text-subtle)] border border-dashed border-[var(--wf-border)] rounded-[2px]">
                      Drop an element or widget here
                    </div>
                  ) : (
                    <div className={`grid ${GRID_COLS_CLASS[cols]} ${GAP_CLASS[merged.gap || 'normal']}`}>
                      {items.map((item: ResolvedDashboardItem, idx) => {
                        const isWidget = item.kind === 'widget';
                        const spanVal = isWidget
                          ? item.cfg.colSpan || 1
                          : item.element.colSpan || 1;
                        const span = Math.min(spanVal, cols) as 1 | 2 | 3 | 4;
                        const selected =
                          selectedItem?.kind === item.kind && selectedItem.id === item.id;
                        const title = isWidget
                          ? item.cfg.title?.trim() || item.widget.label
                          : item.element.title || getElementCatalogItem(item.element.type).label;
                        const accentColor = isWidget
                          ? item.cfg.accentColor
                          : item.element.accentColor;
                        const rowHeight = isWidget
                          ? item.cfg.rowHeight || 'normal'
                          : item.element.rowHeight || 'normal';
                        const boundText =
                          !isWidget ? bindingLabel(item.element, tabs, widgets) : null;
                        const writeText =
                          !isWidget &&
                          item.element.action?.writeTarget &&
                          item.element.action.writeTarget !== 'none' &&
                          item.element.action.writeKey
                            ? `→ ${item.element.action.writeTarget}.${item.element.action.writeKey}`
                            : null;

                        return (
                          <div
                            key={`${item.kind}:${item.id}`}
                            draggable
                            onDragStart={() =>
                              setDragPayload({ kind: 'move', itemKind: item.kind, id: item.id })
                            }
                            onDragEnd={() => {
                              setDragPayload(null);
                              setDropGroupId(null);
                            }}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleDropOnGroup(group.id, item.id);
                            }}
                            onClick={() => setSelectedItem({ kind: item.kind, id: item.id })}
                            className={`${COL_SPAN_CLASS[span]} p-3 rounded-lg border cursor-pointer select-none transition-colors bg-[var(--wf-surface)] flex flex-col justify-between gap-2 min-h-[104px] ${
                              selected
                                ? 'border-[var(--wf-terminal)] ring-1 ring-[var(--wf-terminal)]'
                                : 'border-[var(--wf-border)] hover:border-[var(--wf-border-strong)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <GripVertical className="w-3.5 h-3.5 text-[var(--wf-text-subtle)] shrink-0 cursor-grab" />
                                {!isWidget && (
                                  <span className="text-[var(--wf-terminal)] shrink-0">
                                    {ELEMENT_ICONS[item.element.type]}
                                  </span>
                                )}
                                <span className="text-xs font-medium text-[var(--wf-text)] truncate">
                                  {title}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveItemInGroup(group.id, item.id, -1);
                                  }}
                                  className="p-0.5 text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)] disabled:opacity-25"
                                  title="Move earlier"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === items.length - 1}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveItemInGroup(group.id, item.id, 1);
                                  }}
                                  className="p-0.5 text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)] disabled:opacity-25"
                                  title="Move later"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                                {isWidget ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      updateWidgetCfg(item.id, { hidden: true });
                                      if (selected) setSelectedItem(null);
                                    }}
                                    className="p-0.5 text-[var(--wf-text-subtle)] hover:text-amber-400"
                                    title="Hide from dashboard"
                                  >
                                    <EyeOff className="w-3 h-3" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteElement(item.id);
                                    }}
                                    className="p-0.5 text-[var(--wf-text-subtle)] hover:text-red-400"
                                    title="Remove element"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {(boundText || writeText) && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-[var(--wf-terminal)]">
                                {boundText && (
                                  <span className="inline-flex items-center gap-1 truncate max-w-full">
                                    <Variable className="w-3 h-3 shrink-0" />
                                    {boundText}
                                  </span>
                                )}
                                {writeText && (
                                  <span className="text-sky-400 truncate max-w-full">{writeText}</span>
                                )}
                              </div>
                            )}

                            <div className="flex items-center justify-between text-[10.5px] font-mono text-[var(--wf-text-subtle)]">
                              <span className="flex items-center gap-1.5">
                                {accentColor && (
                                  <span
                                    className="inline-block w-2.5 h-2.5 rounded-full border border-white/20"
                                    style={{ backgroundColor: accentColor }}
                                  />
                                )}
                                {isWidget
                                  ? `flow:${item.widget.type.replace('ui_', '')}`
                                  : item.element.type}{' '}
                                · {rowHeight}
                              </span>
                              <div className="flex items-center gap-1">
                                {([1, 2, 3, 4] as const).map((s) => (
                                  <button
                                    key={s}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (isWidget) updateWidgetCfg(item.id, { colSpan: s });
                                      else updateElement(item.id, { colSpan: s });
                                    }}
                                    className={`px-1 rounded-[2px] border ${
                                      spanVal === s
                                        ? 'border-[var(--wf-terminal)] text-[var(--wf-text)]'
                                        : 'border-transparent hover:border-[var(--wf-border)]'
                                    }`}
                                    title={`Span ${s} column${s > 1 ? 's' : ''}`}
                                  >
                                    {s}×
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      </main>

      {/* Right Inspector: Selected Widget or Element Properties & Variable Bindings */}
      <aside className="w-[300px] shrink-0 border-l border-[var(--wf-border)] bg-[var(--wf-panel)] p-3 overflow-y-auto wf-scroll space-y-4">
        <h2 className="text-[11px] font-mono uppercase text-[var(--wf-text-subtle)]">
          {selectedElement
            ? `${selectedMeta?.label || selectedElement.type} Properties`
            : 'Widget Properties'}
        </h2>

        {selectedElement ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-2 py-1.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[11px] font-mono text-[var(--wf-text-muted)]">
              <span className="flex items-center gap-1.5">
                {ELEMENT_ICONS[selectedElement.type]}
                {selectedElement.type}
              </span>
              <button
                type="button"
                onClick={() => handleDeleteElement(selectedElement.id)}
                className="text-red-400 hover:underline text-[10.5px]"
              >
                Delete
              </button>
            </div>

            <div className="space-y-1">
              <label className="block text-[10.5px] text-[var(--wf-text-muted)]">Title</label>
              <input
                type="text"
                value={selectedElement.title}
                onChange={(e) => updateElement(selectedElement.id, { title: e.target.value })}
                className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[10.5px] text-[var(--wf-text-muted)]">Group</label>
              <select
                value={selectedElement.groupId || merged.groups[0]?.id || ''}
                onChange={(e) => updateElement(selectedElement.id, { groupId: e.target.value })}
                className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
              >
                {merged.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="block text-[10.5px] text-[var(--wf-text-muted)]">Width</label>
                <div className="grid grid-cols-4 gap-0.5">
                  {([1, 2, 3, 4] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => updateElement(selectedElement.id, { colSpan: s })}
                      className={`h-7 rounded-[2px] text-[10.5px] font-mono border ${
                        (selectedElement.colSpan || 1) === s
                          ? 'border-[var(--wf-terminal)] bg-[var(--wf-surface)] text-[var(--wf-text)]'
                          : 'border-[var(--wf-border)] text-[var(--wf-text-muted)]'
                      }`}
                    >
                      {s}×
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-[10.5px] text-[var(--wf-text-muted)]">Height</label>
                <select
                  value={selectedElement.rowHeight || 'normal'}
                  onChange={(e) =>
                    updateElement(selectedElement.id, {
                      rowHeight: e.target.value as 'compact' | 'normal' | 'tall',
                    })
                  }
                  className="w-full h-7 px-1.5 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                >
                  <option value="compact">Compact</option>
                  <option value="normal">Normal</option>
                  <option value="tall">Tall</option>
                </select>
              </div>
            </div>

            {/* Variable Binding (Read) */}
            {selectedMeta?.supportsBinding && (
              <div className="space-y-2 pt-2 border-t border-[var(--wf-border)]">
                <div className="flex items-center gap-1.5 text-[10.5px] font-mono uppercase text-[var(--wf-terminal)]">
                  <Variable className="w-3 h-3" />
                  Read Variable
                </div>
                <select
                  value={selectedElement.binding?.source || 'none'}
                  onChange={(e) => {
                    const source = e.target.value as 'none' | 'global' | 'flow' | 'widget';
                    updateElementBinding(selectedElement.id, {
                      source,
                      flowId: source === 'flow' ? selectedElement.binding?.flowId || tabs[0]?.id : undefined,
                      key: '',
                    });
                  }}
                  className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                >
                  <option value="none">None (static value)</option>
                  <option value="global">Global context variable</option>
                  <option value="flow">Flow context variable</option>
                  <option value="widget">Flow dashboard widget</option>
                </select>

                {selectedElement.binding?.source === 'flow' && (
                  <select
                    value={selectedElement.binding.flowId || tabs[0]?.id || ''}
                    onChange={(e) =>
                      updateElementBinding(selectedElement.id, { flowId: e.target.value })
                    }
                    className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                  >
                    {tabs.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label || t.id}
                      </option>
                    ))}
                  </select>
                )}

                {(selectedElement.binding?.source === 'global' ||
                  selectedElement.binding?.source === 'flow') && (
                  <>
                    <input
                      type="text"
                      list={`wf-read-keys-${selectedElement.id}`}
                      value={selectedElement.binding.key || ''}
                      placeholder="e.g. sensor.temp"
                      onChange={(e) =>
                        updateElementBinding(selectedElement.id, { key: e.target.value })
                      }
                      className="w-full h-8 px-2 text-xs font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                    />
                    <datalist id={`wf-read-keys-${selectedElement.id}`}>
                      {(selectedElement.binding.source === 'global'
                        ? globalKeys
                        : flowKeysForSelected
                      ).map((k) => (
                        <option key={k} value={k} />
                      ))}
                    </datalist>
                  </>
                )}

                {selectedElement.binding?.source === 'widget' && (
                  <select
                    value={selectedElement.binding.key || ''}
                    onChange={(e) =>
                      updateElementBinding(selectedElement.id, { key: e.target.value })
                    }
                    className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                  >
                    <option value="">Select deployed widget...</option>
                    {widgets.map((w) => (
                      <option key={w.nodeId} value={w.nodeId}>
                        {w.label} ({w.type.replace('ui_', '')})
                      </option>
                    ))}
                  </select>
                )}

                {selectedElement.binding?.source === 'none' &&
                  ['metric', 'gauge', 'progress', 'text', 'led'].includes(selectedElement.type) && (
                    <div className="space-y-1">
                      <label className="block text-[10.5px] text-[var(--wf-text-muted)]">
                        Static Value
                      </label>
                      <input
                        type="text"
                        value={selectedElement.props?.staticValue ?? ''}
                        placeholder="e.g. 42.5 or Ready"
                        onChange={(e) =>
                          updateElementProps(selectedElement.id, { staticValue: e.target.value })
                        }
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                  )}
              </div>
            )}

            {/* Action / Write Target (for interactive elements) */}
            {selectedMeta?.supportsAction && (
              <div className="space-y-2 pt-2 border-t border-[var(--wf-border)]">
                <div className="text-[10.5px] font-mono uppercase text-sky-400">
                  Write Variable / Trigger
                </div>
                <select
                  value={selectedElement.action?.writeTarget || 'none'}
                  onChange={(e) => {
                    const writeTarget = e.target.value as 'none' | 'global' | 'flow';
                    updateElementAction(selectedElement.id, {
                      writeTarget,
                      writeFlowId:
                        writeTarget === 'flow'
                          ? selectedElement.action?.writeFlowId || tabs[0]?.id
                          : undefined,
                    });
                  }}
                  className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                >
                  <option value="none">Do not write variable</option>
                  <option value="global">Write to global context</option>
                  <option value="flow">Write to flow context</option>
                </select>

                {selectedElement.action?.writeTarget === 'flow' && (
                  <select
                    value={selectedElement.action.writeFlowId || tabs[0]?.id || ''}
                    onChange={(e) =>
                      updateElementAction(selectedElement.id, { writeFlowId: e.target.value })
                    }
                    className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                  >
                    {tabs.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label || t.id}
                      </option>
                    ))}
                  </select>
                )}

                {(selectedElement.action?.writeTarget === 'global' ||
                  selectedElement.action?.writeTarget === 'flow') && (
                  <>
                    <input
                      type="text"
                      list={`wf-write-keys-${selectedElement.id}`}
                      value={selectedElement.action.writeKey || ''}
                      placeholder="e.g. setpoint.speed"
                      onChange={(e) =>
                        updateElementAction(selectedElement.id, { writeKey: e.target.value })
                      }
                      className="w-full h-8 px-2 text-xs font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                    />
                    <datalist id={`wf-write-keys-${selectedElement.id}`}>
                      {(selectedElement.action.writeTarget === 'global'
                        ? globalKeys
                        : writeFlowKeysForSelected
                      ).map((k) => (
                        <option key={k} value={k} />
                      ))}
                    </datalist>
                  </>
                )}

                <div className="space-y-1">
                  <label className="block text-[10.5px] text-[var(--wf-text-muted)]">
                    Also Trigger Flow Node (optional)
                  </label>
                  <select
                    value={selectedElement.action?.triggerNodeId || ''}
                    onChange={(e) =>
                      updateElementAction(selectedElement.id, { triggerNodeId: e.target.value })
                    }
                    className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                  >
                    <option value="">None</option>
                    {triggerableNodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name || n.label || n.type} ({n.type})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedElement.type === 'button' && (
                  <>
                    <div className="space-y-1">
                      <label className="block text-[10.5px] text-[var(--wf-text-muted)]">
                        Button Label
                      </label>
                      <input
                        type="text"
                        value={selectedElement.props?.buttonLabel ?? ''}
                        onChange={(e) =>
                          updateElementProps(selectedElement.id, { buttonLabel: e.target.value })
                        }
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10.5px] text-[var(--wf-text-muted)]">
                        Payload / Value to Send
                      </label>
                      <input
                        type="text"
                        value={selectedElement.action?.payload ?? ''}
                        placeholder='e.g. true, 1, or {"cmd":"start"}'
                        onChange={(e) =>
                          updateElementAction(selectedElement.id, { payload: e.target.value })
                        }
                        className="w-full h-8 px-2 text-xs font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Element-specific Options */}
            <div className="space-y-2 pt-2 border-t border-[var(--wf-border)]">
              <div className="text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
                Options
              </div>

              {['gauge', 'progress', 'slider'].includes(selectedElement.type) && (
                <div className="grid grid-cols-3 gap-1.5">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">Min</label>
                    <input
                      type="number"
                      value={selectedElement.props?.min ?? 0}
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { min: Number(e.target.value) })
                      }
                      className="w-full h-7 px-1.5 text-xs font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">Max</label>
                    <input
                      type="number"
                      value={selectedElement.props?.max ?? 100}
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { max: Number(e.target.value) })
                      }
                      className="w-full h-7 px-1.5 text-xs font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">Step</label>
                    <input
                      type="number"
                      value={selectedElement.props?.step ?? 1}
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { step: Number(e.target.value) })
                      }
                      className="w-full h-7 px-1.5 text-xs font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                </div>
              )}

              {['gauge', 'metric', 'chart', 'progress', 'slider'].includes(selectedElement.type) && (
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">Unit</label>
                    <input
                      type="text"
                      value={selectedElement.props?.unit ?? ''}
                      placeholder="°C, PSI, %"
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { unit: e.target.value })
                      }
                      className="w-full h-7 px-1.5 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">
                      Decimals
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={6}
                      value={selectedElement.props?.decimals ?? 1}
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { decimals: Number(e.target.value) })
                      }
                      className="w-full h-7 px-1.5 text-xs font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                </div>
              )}

              {(selectedElement.type === 'led' || selectedElement.type === 'switch') && (
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">On label</label>
                    <input
                      type="text"
                      value={selectedElement.props?.onLabel ?? 'ON'}
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { onLabel: e.target.value })
                      }
                      className="w-full h-7 px-1.5 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">
                      Off label
                    </label>
                    <input
                      type="text"
                      value={selectedElement.props?.offLabel ?? 'OFF'}
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { offLabel: e.target.value })
                      }
                      className="w-full h-7 px-1.5 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                </div>
              )}

              {selectedElement.type === 'input' && (
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">Type</label>
                    <select
                      value={selectedElement.props?.inputType || 'text'}
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, {
                          inputType: e.target.value as 'text' | 'number',
                        })
                      }
                      className="w-full h-7 px-1.5 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    >
                      <option value="text">Text</option>
                      <option value="number">Number</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">
                      Placeholder
                    </label>
                    <input
                      type="text"
                      value={selectedElement.props?.placeholder ?? ''}
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { placeholder: e.target.value })
                      }
                      className="w-full h-7 px-1.5 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                </div>
              )}

              {selectedElement.type === 'note' && (
                <div className="space-y-1">
                  <label className="block text-[10px] text-[var(--wf-text-muted)]">Note Text</label>
                  <textarea
                    rows={4}
                    value={selectedElement.props?.content ?? ''}
                    onChange={(e) =>
                      updateElementProps(selectedElement.id, { content: e.target.value })
                    }
                    className="w-full p-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                  />
                </div>
              )}

              {(selectedElement.type === 'image' || selectedElement.type === 'media') && (
                <div className="space-y-2">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">
                      Media URL or Uploaded File
                    </label>
                    <input
                      type="text"
                      value={
                        selectedElement.type === 'media'
                          ? (selectedElement.props?.mediaUrl ?? '')
                          : (selectedElement.props?.imageUrl ?? '')
                      }
                      placeholder="https://... or upload below"
                      onChange={(e) =>
                        updateElementProps(
                          selectedElement.id,
                          selectedElement.type === 'media'
                            ? { mediaUrl: e.target.value }
                            : { imageUrl: e.target.value },
                        )
                      }
                      className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                  <label className="w-full h-8 px-2.5 inline-flex items-center justify-center gap-1.5 rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-surface)] hover:border-[var(--wf-terminal)] text-[11px] font-medium text-[var(--wf-text)] cursor-pointer transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingMedia ? 'Uploading...' : 'Upload Image / GIF / Video / PDF'}</span>
                    <input
                      type="file"
                      accept={ACCEPTED_MEDIA_FILES}
                      disabled={uploadingMedia}
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setMediaUploadErr(null);
                        setUploadingMedia(true);
                        try {
                          const saved = await uploadMediaFile(file);
                          updateElementProps(
                            selectedElement.id,
                            selectedElement.type === 'media'
                              ? { mediaUrl: saved.url }
                              : { imageUrl: saved.url },
                          );
                        } catch (err) {
                          setMediaUploadErr((err as Error).message);
                        } finally {
                          setUploadingMedia(false);
                        }
                      }}
                    />
                  </label>
                  {mediaUploadErr && (
                    <p className="text-[10px] text-red-400">{mediaUploadErr}</p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Type</label>
                      <select
                        value={selectedElement.props?.mediaType ?? 'auto'}
                        onChange={(e) =>
                          updateElementProps(selectedElement.id, {
                            mediaType: e.target.value as NonNullable<DashboardElementConfig['props']>['mediaType'],
                          })
                        }
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      >
                        <option value="auto">Auto</option>
                        <option value="image">Image</option>
                        <option value="gif">GIF</option>
                        <option value="video">Video</option>
                        <option value="audio">Audio</option>
                        <option value="svg">SVG</option>
                        <option value="pdf">PDF</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Fit</label>
                      <select
                        value={selectedElement.props?.fit ?? 'contain'}
                        onChange={(e) =>
                          updateElementProps(selectedElement.id, {
                            fit: e.target.value as 'contain' | 'cover' | 'fill',
                          })
                        }
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      >
                        <option value="contain">Contain</option>
                        <option value="cover">Cover</option>
                        <option value="fill">Fill</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Height (px)</label>
                      <input
                        type="number"
                        min={100}
                        max={900}
                        value={selectedElement.props?.height ?? 260}
                        onChange={(e) =>
                          updateElementProps(selectedElement.id, {
                            height: Number(e.target.value) || 260,
                          })
                        }
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Caption</label>
                      <input
                        type="text"
                        value={selectedElement.props?.caption ?? ''}
                        placeholder="Optional caption"
                        onChange={(e) =>
                          updateElementProps(selectedElement.id, { caption: e.target.value })
                        }
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                  </div>
                  {selectedElement.type === 'media' && (
                    <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px] text-[var(--wf-text-muted)]">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedElement.props?.controls !== false}
                          onChange={(e) =>
                            updateElementProps(selectedElement.id, { controls: e.target.checked })
                          }
                        />
                        <span>Controls</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedElement.props?.autoplay)}
                          onChange={(e) =>
                            updateElementProps(selectedElement.id, { autoplay: e.target.checked })
                          }
                        />
                        <span>Autoplay</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedElement.props?.loop)}
                          onChange={(e) =>
                            updateElementProps(selectedElement.id, { loop: e.target.checked })
                          }
                        />
                        <span>Loop</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedElement.props?.muted !== false}
                          onChange={(e) =>
                            updateElementProps(selectedElement.id, { muted: e.target.checked })
                          }
                        />
                        <span>Muted</span>
                      </label>
                    </div>
                  )}
                </div>
              )}

              {selectedElement.type === 'template' && (
                <div className="space-y-2">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">
                      Frame Height (px)
                    </label>
                    <input
                      type="number"
                      min={80}
                      max={900}
                      value={selectedElement.props?.height ?? 220}
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, {
                          height: Number(e.target.value) || 220,
                        })
                      }
                      className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">
                      HTML / CSS / JS Template
                    </label>
                    <CodeEditor
                      value={selectedElement.props?.templateCode ?? ''}
                      onChange={(val) =>
                        updateElementProps(selectedElement.id, { templateCode: val })
                      }
                      language="html"
                      rows={10}
                    />
                    <p className="text-[10px] text-[var(--wf-text-subtle)] leading-relaxed">
                      Runs inside a sandboxed frame. Call <code>window.send(value)</code> to emit
                      events, or listen for <code>nodesyntax:msg</code> for live bound variable
                      updates. For C# HTML generation, use the <strong>TEMPLATE (UI)</strong> flow
                      node with Language set to C#.
                    </p>
                  </div>
                </div>
              )}

              {selectedElement.type === 'table' && (
                <div className="space-y-2">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">
                      Columns (comma-separated, optional)
                    </label>
                    <input
                      type="text"
                      value={selectedElement.props?.columnsText ?? ''}
                      placeholder="eg: (tag, value, unit, status)"
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { columnsText: e.target.value })
                      }
                      className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Rows / page</label>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={selectedElement.props?.pageSize ?? 10}
                        onChange={(e) =>
                          updateElementProps(selectedElement.id, { pageSize: Number(e.target.value) || 10 })
                        }
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Max Height (px)</label>
                      <input
                        type="number"
                        min={120}
                        max={900}
                        value={selectedElement.props?.height ?? 280}
                        onChange={(e) =>
                          updateElementProps(selectedElement.id, { height: Number(e.target.value) || 280 })
                        }
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-4 text-[11px] text-[var(--wf-text-muted)]">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedElement.props?.searchable !== false}
                        onChange={(e) =>
                          updateElementProps(selectedElement.id, { searchable: e.target.checked })
                        }
                      />
                      Searchable
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedElement.props?.showExport !== false}
                        onChange={(e) =>
                          updateElementProps(selectedElement.id, { showExport: e.target.checked })
                        }
                      />
                      CSV Export
                    </label>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">
                      Fallback / Sample JSON Array
                    </label>
                    <textarea
                      rows={4}
                      value={selectedElement.props?.sampleDataText ?? ''}
                      placeholder='eg: ([{"tag":"T1","value":24.5}])'
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { sampleDataText: e.target.value })
                      }
                      className="w-full px-2 py-1.5 text-[11px] font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic"
                    />
                  </div>
                </div>
              )}

              {selectedElement.type === 'form' && (
                <div className="space-y-2">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">
                      Fields (Label | key | type | required | opt1/opt2)
                    </label>
                    <textarea
                      rows={5}
                      value={selectedElement.props?.formFieldsText ?? ''}
                      placeholder="eg: (Setpoint | setpoint | number | true)"
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { formFieldsText: e.target.value })
                      }
                      className="w-full px-2 py-1.5 text-[11px] font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Submit Label</label>
                      <input
                        type="text"
                        value={selectedElement.props?.submitLabel ?? 'Submit'}
                        onChange={(e) =>
                          updateElementProps(selectedElement.id, { submitLabel: e.target.value })
                        }
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Reset Label</label>
                      <input
                        type="text"
                        value={selectedElement.props?.cancelLabel ?? 'Reset'}
                        onChange={(e) =>
                          updateElementProps(selectedElement.id, { cancelLabel: e.target.value })
                        }
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {(selectedElement.type === 'dropdown' || selectedElement.type === 'buttongroup') && (
                <div className="space-y-2">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">
                      Options (Label:value per line)
                    </label>
                    <textarea
                      rows={4}
                      value={selectedElement.props?.optionsText ?? ''}
                      placeholder="eg: (Auto Mode:AUTO)"
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { optionsText: e.target.value })
                      }
                      className="w-full px-2 py-1.5 text-[11px] font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic"
                    />
                  </div>
                  {selectedElement.type === 'dropdown' && (
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Placeholder</label>
                      <input
                        type="text"
                        value={selectedElement.props?.placeholder ?? ''}
                        placeholder="eg: (Choose option...)"
                        onChange={(e) =>
                          updateElementProps(selectedElement.id, { placeholder: e.target.value })
                        }
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic"
                      />
                    </div>
                  )}
                </div>
              )}

              {selectedElement.type === 'numeric' && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">Min</label>
                    <input
                      type="number"
                      value={selectedElement.props?.min ?? 0}
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { min: Number(e.target.value) })
                      }
                      className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">Max</label>
                    <input
                      type="number"
                      value={selectedElement.props?.max ?? 100}
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { max: Number(e.target.value) })
                      }
                      className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">Step</label>
                    <input
                      type="number"
                      value={selectedElement.props?.step ?? 1}
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { step: Number(e.target.value) || 1 })
                      }
                      className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">Unit</label>
                    <input
                      type="text"
                      value={selectedElement.props?.unit ?? ''}
                      placeholder="eg: (°C)"
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { unit: e.target.value })
                      }
                      className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic"
                    />
                  </div>
                </div>
              )}

              {selectedElement.type === 'notification' && (
                <div className="space-y-2">
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">Severity</label>
                    <select
                      value={selectedElement.props?.severity ?? 'info'}
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, {
                          severity: e.target.value as 'info' | 'success' | 'warning' | 'error',
                        })
                      }
                      className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    >
                      <option value="info">Info (blue)</option>
                      <option value="success">Success (green)</option>
                      <option value="warning">Warning (amber)</option>
                      <option value="error">Error / Alarm (red)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">Default Message</label>
                    <input
                      type="text"
                      value={selectedElement.props?.content ?? ''}
                      placeholder="eg: (System operating normally)"
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { content: e.target.value })
                      }
                      className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-[10.5px] text-[var(--wf-text-muted)]">Accent Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={selectedElement.accentColor || '#0d9488'}
                    onChange={(e) =>
                      updateElement(selectedElement.id, { accentColor: e.target.value })
                    }
                    className="w-9 h-8 rounded-[2px] border border-[var(--wf-border)] bg-transparent cursor-pointer"
                  />
                  <input
                    type="text"
                    value={selectedElement.accentColor || ''}
                    placeholder="Default"
                    onChange={(e) =>
                      updateElement(selectedElement.id, { accentColor: e.target.value })
                    }
                    className="flex-1 min-w-0 h-8 px-2 text-xs font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                  />
                  {selectedElement.accentColor && (
                    <button
                      type="button"
                      onClick={() => updateElement(selectedElement.id, { accentColor: undefined })}
                      className="text-[10.5px] text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)]"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[var(--wf-text)] pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!selectedElement.hidden}
                  onChange={(e) =>
                    updateElement(selectedElement.id, { hidden: !e.target.checked })
                  }
                  className="accent-[var(--wf-terminal)]"
                />
                <span>Visible on dashboard</span>
              </label>
            </div>
          </div>
        ) : selectedWidget && selectedWidgetCfg ? (
          <div className="space-y-3">
            <div className="px-2 py-1.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[11px] font-mono text-[var(--wf-text-muted)]">
              flow:{selectedWidget.type} · {selectedWidget.label}
            </div>

            <div className="space-y-1">
              <label className="block text-[10.5px] text-[var(--wf-text-muted)]">Display Title</label>
              <input
                type="text"
                value={selectedWidgetCfg.title ?? ''}
                placeholder={selectedWidget.label}
                onChange={(e) => updateWidgetCfg(selectedWidget.nodeId, { title: e.target.value })}
                className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[10.5px] text-[var(--wf-text-muted)]">Group</label>
              <select
                value={selectedWidgetCfg.groupId || merged.groups[0]?.id || ''}
                onChange={(e) =>
                  updateWidgetCfg(selectedWidget.nodeId, { groupId: e.target.value })
                }
                className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
              >
                {merged.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[10.5px] text-[var(--wf-text-muted)]">Width (Columns)</label>
              <div className="grid grid-cols-4 gap-1">
                {([1, 2, 3, 4] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => updateWidgetCfg(selectedWidget.nodeId, { colSpan: s })}
                    className={`h-7 rounded-[2px] text-[11px] font-mono border ${
                      (selectedWidgetCfg.colSpan || 1) === s
                        ? 'border-[var(--wf-terminal)] bg-[var(--wf-surface)] text-[var(--wf-text)]'
                        : 'border-[var(--wf-border)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
                    }`}
                  >
                    {s}×
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[10.5px] text-[var(--wf-text-muted)]">Height</label>
              <select
                value={selectedWidgetCfg.rowHeight || 'normal'}
                onChange={(e) =>
                  updateWidgetCfg(selectedWidget.nodeId, {
                    rowHeight: e.target.value as 'compact' | 'normal' | 'tall',
                  })
                }
                className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
              >
                <option value="compact">Compact</option>
                <option value="normal">Normal</option>
                <option value="tall">Tall</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[10.5px] text-[var(--wf-text-muted)]">Accent Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={selectedWidgetCfg.accentColor || '#0d9488'}
                  onChange={(e) =>
                    updateWidgetCfg(selectedWidget.nodeId, { accentColor: e.target.value })
                  }
                  className="w-9 h-8 rounded-[2px] border border-[var(--wf-border)] bg-transparent cursor-pointer"
                />
                <input
                  type="text"
                  value={selectedWidgetCfg.accentColor || ''}
                  placeholder="Default"
                  onChange={(e) =>
                    updateWidgetCfg(selectedWidget.nodeId, { accentColor: e.target.value })
                  }
                  className="flex-1 min-w-0 h-8 px-2 text-xs font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                />
                {selectedWidgetCfg.accentColor && (
                  <button
                    type="button"
                    onClick={() =>
                      updateWidgetCfg(selectedWidget.nodeId, { accentColor: undefined })
                    }
                    className="text-[10.5px] text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)]"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--wf-text)] pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={!selectedWidgetCfg.hidden}
                onChange={(e) =>
                  updateWidgetCfg(selectedWidget.nodeId, { hidden: !e.target.checked })
                }
                className="accent-[var(--wf-terminal)]"
              />
              <span>Visible on dashboard</span>
            </label>
          </div>
        ) : (
          <p className="text-xs text-[var(--wf-text-muted)] leading-relaxed">
            Drag elements from the left palette onto a group, or click any card to configure its title, variable bindings, control actions, size, and color.
          </p>
        )}
      </aside>
    </div>
  );
}
