import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  Bell,
  Calendar,
  Check,
  ChevronDown,
  CircleDot,
  Clock,
  Code2,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Film,
  Gauge,
  Globe,
  GripVertical,
  Hash,
  Heading,
  Image as ImageIcon,
  LayoutGrid,
  Minus,
  MousePointerClick,
  Palette,
  PanelLeft,
  PieChart,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  StickyNote,
  Table2,
  TextCursorInput,
  ToggleLeft,
  Trash2,
  TrendingUp,
  Type,
  Undo2,
  Upload,
  Variable,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
import { DashboardItemPreview } from './DashboardItemPreview';
import { FlowWidgetSettings } from './FlowWidgetSettings';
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
  kpi: <TrendingUp className="w-3.5 h-3.5" />,
  donut: <PieChart className="w-3.5 h-3.5" />,
  map: <Globe className="w-3.5 h-3.5" />,
  alerts: <ShieldAlert className="w-3.5 h-3.5" />,
  ranked_bars: <BarChart3 className="w-3.5 h-3.5" />,
  posture_ring: <ShieldCheck className="w-3.5 h-3.5" />,
  timeline: <Clock className="w-3.5 h-3.5" />,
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

const ROW_HEIGHT_STEPS: Array<'compact' | 'normal' | 'tall'> = ['compact', 'normal', 'tall'];

interface ResizeState {
  kind: 'widget' | 'element';
  id: string;
  startX: number;
  startY: number;
  startSpan: 1 | 2 | 3 | 4;
  startHeight: 'compact' | 'normal' | 'tall';
  cols: 1 | 2 | 3 | 4;
  gridWidth: number;
  liveSpan: 1 | 2 | 3 | 4;
  liveHeight: 'compact' | 'normal' | 'tall';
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
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [activeGroupId, setActiveGroupId] = useState<string>('');
  const [selectedItem, setSelectedItem] = useState<{ kind: 'widget' | 'element'; id: string } | null>(
    null,
  );
  const [dragPayload, setDragPayload] = useState<DragPayload | null>(null);
  const [dropTarget, setDropTarget] = useState<{ groupId: string; beforeId?: string } | null>(null);
  const [resizing, setResizing] = useState<ResizeState | null>(null);
  const [showSettingsPopover, setShowSettingsPopover] = useState(false);
  const [showHiddenPopover, setShowHiddenPopover] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteGroupId, setConfirmDeleteGroupId] = useState<string | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaUploadErr, setMediaUploadErr] = useState<string | null>(null);

  // Undo / redo history stacks
  const [undoStack, setUndoStack] = useState<DashboardLayoutConfig[]>([]);
  const [redoStack, setRedoStack] = useState<DashboardLayoutConfig[]>([]);
  const lastHistoryPushRef = useRef<number>(0);

  const settingsRef = useRef<HTMLDivElement | null>(null);
  const hiddenRef = useRef<HTMLDivElement | null>(null);
  const gridRefs = useRef<Record<string, HTMLDivElement | null>>({});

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

  // Keep activeGroupId pointing at a valid group
  useEffect(() => {
    if (groups.length === 0) {
      if (activeGroupId) setActiveGroupId('');
      return;
    }
    if (!activeGroupId || !groups.some((g) => g.group.id === activeGroupId)) {
      setActiveGroupId(groups[0].group.id);
    }
  }, [groups, activeGroupId]);

  // Close popovers on outside click
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (showSettingsPopover && settingsRef.current && !settingsRef.current.contains(target)) {
        setShowSettingsPopover(false);
      }
      if (showHiddenPopover && hiddenRef.current && !hiddenRef.current.contains(target)) {
        setShowHiddenPopover(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [showSettingsPopover, showHiddenPopover]);

  // Auto-cancel confirmations after 3.5s
  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 3500);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  useEffect(() => {
    if (!confirmDeleteGroupId) return;
    const t = window.setTimeout(() => setConfirmDeleteGroupId(null), 3500);
    return () => window.clearTimeout(t);
  }, [confirmDeleteGroupId]);

  const commitLayout = useCallback(
    (next: DashboardLayoutConfig, forceHistory = false) => {
      const now = Date.now();
      if (forceHistory || now - lastHistoryPushRef.current > 450) {
        setUndoStack((prev) => [...prev.slice(-39), merged]);
        setRedoStack([]);
        lastHistoryPushRef.current = now;
      }
      onChangeLayout(next);
    },
    [merged, onChangeLayout],
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-39), merged]);
      onChangeLayout(previous);
      return prev.slice(0, -1);
    });
  }, [merged, onChangeLayout]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-39), merged]);
      onChangeLayout(next);
      return prev.slice(0, -1);
    });
  }, [merged, onChangeLayout]);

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

  const ensureAtLeastOneGroup = (
    current: DashboardLayoutConfig,
  ): { next: DashboardLayoutConfig; groupId: string } => {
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
    commitLayout({
      ...merged,
      widgets: {
        ...merged.widgets,
        [nodeId]: { ...existing, ...patch, nodeId },
      },
    });
  };

  const updateElement = (id: string, patch: Partial<DashboardElementConfig>) => {
    commitLayout({
      ...merged,
      elements: elements.map((el) => (el.id === id ? { ...el, ...patch, id } : el)),
    });
  };

  const updateElementBinding = (
    id: string,
    patch: Partial<NonNullable<DashboardElementConfig['binding']>>,
  ) => {
    commitLayout({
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
    commitLayout({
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
    commitLayout({
      ...merged,
      elements: elements.map((el) =>
        el.id === id ? { ...el, props: { ...el.props, ...patch } } : el,
      ),
    });
  };

  const handleDeleteElement = useCallback(
    (id: string) => {
      commitLayout(
        {
          ...merged,
          elements: elements.filter((el) => el.id !== id),
        },
        true,
      );
      if (selectedItem?.kind === 'element' && selectedItem.id === id) {
        setSelectedItem(null);
      }
    },
    [commitLayout, elements, merged, selectedItem],
  );

  const handleDuplicateElement = (id: string) => {
    const source = elements.find((el) => el.id === id);
    if (!source) return;
    const gid = source.groupId || merged.groups[0]?.id || '';
    const clone: DashboardElementConfig = {
      ...source,
      id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: source.title ? `${source.title} (Copy)` : 'Copy',
      binding: source.binding ? { ...source.binding } : undefined,
      action: source.action ? { ...source.action } : undefined,
      props: source.props ? { ...source.props } : undefined,
      groupId: gid,
    };

    const currentEntries = (groups.find((g) => g.group.id === gid)?.items || []).map((i) => ({
      kind: i.kind,
      id: i.id,
    }));
    const idx = currentEntries.findIndex((i) => i.kind === 'element' && i.id === id);
    if (idx >= 0) {
      currentEntries.splice(idx + 1, 0, { kind: 'element', id: clone.id });
    } else {
      currentEntries.push({ kind: 'element', id: clone.id });
    }

    const nextWidgets = { ...merged.widgets };
    const nextElements = [...elements, clone].map((el) => {
      const pos = currentEntries.findIndex((i) => i.kind === 'element' && i.id === el.id);
      return pos >= 0 ? { ...el, groupId: gid, order: pos } : el;
    });
    currentEntries.forEach((entry, pos) => {
      if (entry.kind === 'widget' && nextWidgets[entry.id]) {
        nextWidgets[entry.id] = { ...nextWidgets[entry.id], groupId: gid, order: pos };
      }
    });

    commitLayout({ ...merged, widgets: nextWidgets, elements: nextElements }, true);
    setSelectedItem({ kind: 'element', id: clone.id });
  };

  const handleAddElement = (
    type: DashboardElementType,
    targetGroupId?: string,
    insertBeforeId?: string,
  ) => {
    const ensured = ensureAtLeastOneGroup(merged);
    const base = ensured.next;
    const preferredGroup = targetGroupId || activeGroupId;
    const gid =
      preferredGroup && base.groups.some((g) => g.id === preferredGroup)
        ? preferredGroup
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

    commitLayout(
      {
        ...base,
        widgets: nextWidgets,
        elements: nextElements,
      },
      true,
    );
    setActiveGroupId(gid);
    setSelectedItem({ kind: 'element', id: newEl.id });
  };

  const handleAddGroup = () => {
    const id = `grp_${Date.now()}`;
    const newGroup: DashboardLayoutGroupConfig = {
      id,
      title: `Section ${merged.groups.length + 1}`,
      order: merged.groups.length,
      columns: merged.defaultColumns || 3,
      collapsed: false,
    };
    commitLayout(
      {
        ...merged,
        groups: [...merged.groups, newGroup],
      },
      true,
    );
    setActiveGroupId(id);
  };

  const handleUpdateGroup = (
    groupId: string,
    patch: Partial<DashboardLayoutGroupConfig>,
    forceHistory = false,
  ) => {
    commitLayout(
      {
        ...merged,
        groups: merged.groups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)),
      },
      forceHistory,
    );
  };

  const handleMoveGroup = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= merged.groups.length) return;
    const copy = [...merged.groups];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    commitLayout(
      {
        ...merged,
        groups: copy.map((g, i) => ({ ...g, order: i })),
      },
      true,
    );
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
    commitLayout(
      {
        ...merged,
        groups: remaining.map((g, i) => ({ ...g, order: i })),
        widgets: nextWidgets,
        elements: nextElements,
      },
      true,
    );
    if (activeGroupId === groupId) setActiveGroupId(fallbackGroupId);
    setConfirmDeleteGroupId(null);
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

    commitLayout(
      {
        ...merged,
        widgets: nextWidgets,
        elements: nextElements,
      },
      true,
    );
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
      setActiveGroupId(targetGroupId);
    }
    setDragPayload(null);
    setDropTarget(null);
  };

  // Drag-to-resize corner handle pointer tracking
  const resizingRef = useRef<ResizeState | null>(null);
  resizingRef.current = resizing;

  const startResize = (
    e: React.PointerEvent,
    groupId: string,
    cols: 1 | 2 | 3 | 4,
    item: ResolvedDashboardItem,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const gridEl = gridRefs.current[groupId];
    const gridWidth = gridEl ? gridEl.getBoundingClientRect().width : 900;
    const isWidget = item.kind === 'widget';
    const rawSpan = isWidget ? item.cfg.colSpan || 1 : item.element.colSpan || 1;
    const startSpan = Math.min(rawSpan, cols) as 1 | 2 | 3 | 4;
    const startHeight = (
      isWidget ? item.cfg.rowHeight || 'normal' : item.element.rowHeight || 'normal'
    ) as 'compact' | 'normal' | 'tall';

    // Capture a single undo snapshot at the start of resize
    setUndoStack((prev) => [...prev.slice(-39), merged]);
    setRedoStack([]);

    setSelectedItem({ kind: item.kind, id: item.id });
    setResizing({
      kind: item.kind,
      id: item.id,
      startX: e.clientX,
      startY: e.clientY,
      startSpan,
      startHeight,
      cols,
      gridWidth,
      liveSpan: startSpan,
      liveHeight: startHeight,
    });
  };

  useEffect(() => {
    if (!resizing) return;

    const handleMove = (e: PointerEvent) => {
      const state = resizingRef.current;
      if (!state) return;

      const colWidth = Math.max(120, state.gridWidth / state.cols);
      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;

      const spanDelta = Math.round(dx / colWidth);
      const nextSpan = Math.max(1, Math.min(state.cols, state.startSpan + spanDelta)) as
        | 1
        | 2
        | 3
        | 4;

      const startIdx = ROW_HEIGHT_STEPS.indexOf(state.startHeight);
      const heightStep = dy > 44 ? 1 : dy < -44 ? -1 : 0;
      const nextHeight =
        ROW_HEIGHT_STEPS[Math.max(0, Math.min(ROW_HEIGHT_STEPS.length - 1, startIdx + heightStep))];

      if (nextSpan !== state.liveSpan || nextHeight !== state.liveHeight) {
        setResizing((prev) =>
          prev ? { ...prev, liveSpan: nextSpan, liveHeight: nextHeight } : null,
        );
        if (state.kind === 'widget') {
          const existing = merged.widgets[state.id] || {
            nodeId: state.id,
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
              [state.id]: {
                ...existing,
                colSpan: nextSpan,
                rowHeight: nextHeight,
                nodeId: state.id,
              },
            },
          });
        } else {
          onChangeLayout({
            ...merged,
            elements: (merged.elements || []).map((el) =>
              el.id === state.id
                ? { ...el, colSpan: nextSpan, rowHeight: nextHeight }
                : el,
            ),
          });
        }
      }
    };

    const handleUp = () => {
      setResizing(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'nwse-resize';
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, [resizing, merged, onChangeLayout]);

  // Keyboard shortcuts: Undo, Redo, Save, Escape, Delete
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void onSaveLayout(merged);
        return;
      }

      if (!inEditable && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (!inEditable && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (e.key === 'Escape') {
        if (showSettingsPopover) setShowSettingsPopover(false);
        else if (showHiddenPopover) setShowHiddenPopover(false);
        else if (confirmReset) setConfirmReset(false);
        else if (confirmDeleteGroupId) setConfirmDeleteGroupId(null);
        else setSelectedItem(null);
        return;
      }

      if (
        !inEditable &&
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedItem?.kind === 'element'
      ) {
        e.preventDefault();
        handleDeleteElement(selectedItem.id);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    confirmDeleteGroupId,
    confirmReset,
    handleDeleteElement,
    handleRedo,
    handleUndo,
    merged,
    onSaveLayout,
    selectedItem,
    showHiddenPopover,
    showSettingsPopover,
  ]);

  const filteredCatalog = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return DASHBOARD_ELEMENT_CATALOG;
    return DASHBOARD_ELEMENT_CATALOG.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q),
    );
  }, [paletteQuery]);

  const selectedMeta = selectedElement ? getElementCatalogItem(selectedElement.type) : null;
  const activeGroupTitle =
    groups.find((g) => g.group.id === activeGroupId)?.group.title || 'Dashboard';

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[var(--wf-bg)]">
      {/* Top WYSIWYG Editor Toolbar */}
      <header className="h-11 shrink-0 px-3 flex items-center justify-between gap-2 border-b border-[var(--wf-border)] bg-[var(--wf-panel)]">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onPreviewDashboard}
            className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-[3px] border border-[var(--wf-border)] bg-[var(--wf-surface)] hover:border-[var(--wf-border-strong)] text-xs font-medium text-[var(--wf-text)] whitespace-nowrap shrink-0 transition-colors"
            title="Return to live dashboard"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Done</span>
          </button>

          <span className="h-4 w-px bg-[var(--wf-border)] mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={() => setPaletteOpen((o) => !o)}
            className={`h-7 px-2.5 inline-flex items-center gap-1.5 rounded-[3px] border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              paletteOpen
                ? 'border-[var(--wf-terminal)]/70 bg-[var(--wf-terminal)]/10 text-[var(--wf-text)]'
                : 'border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:border-[var(--wf-border-strong)]'
            }`}
            title="Show or hide the widget list"
          >
            <PanelLeft className="w-3.5 h-3.5" />
            <span>Add Widgets</span>
          </button>

          <div className="flex items-center gap-0.5 ml-1 shrink-0">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              className="w-7 h-7 inline-flex items-center justify-center rounded-[3px] border border-transparent hover:border-[var(--wf-border)] hover:bg-[var(--wf-surface)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] disabled:opacity-30 disabled:pointer-events-none transition-colors"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              className="w-7 h-7 inline-flex items-center justify-center rounded-[3px] border border-transparent hover:border-[var(--wf-border)] hover:bg-[var(--wf-surface)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] disabled:opacity-30 disabled:pointer-events-none transition-colors"
              title="Redo (Ctrl+Y)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Hidden items quick-restore */}
          {hiddenItems.length > 0 && (
            <div className="relative" ref={hiddenRef}>
              <button
                type="button"
                onClick={() => {
                  setShowHiddenPopover((v) => !v);
                  setShowSettingsPopover(false);
                }}
                className={`h-7 px-2.5 inline-flex items-center gap-1.5 rounded-[3px] border text-xs whitespace-nowrap shrink-0 transition-colors ${
                  showHiddenPopover
                    ? 'border-[var(--wf-terminal)] bg-[var(--wf-surface)] text-[var(--wf-text)]'
                    : 'border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
                }`}
                title="Restore hidden widgets or elements"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span className="tabular-nums">Hidden ({hiddenItems.length})</span>
              </button>
              {showHiddenPopover && (
                <div className="absolute right-0 top-9 z-40 w-72 p-2.5 rounded-md border border-[var(--wf-border-strong)] bg-[var(--wf-panel)] shadow-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[var(--wf-text)]">
                      Hidden Items
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowHiddenPopover(false)}
                      className="text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1 max-h-56 overflow-y-auto wf-scroll">
                    {hiddenItems.map((item) => {
                      const label =
                        item.kind === 'widget'
                          ? item.cfg.title?.trim() || item.widget.label
                          : item.element.title || item.element.type;
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[3px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-xs"
                        >
                          <span className="truncate text-[var(--wf-text-muted)]">{label}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                item.kind === 'widget'
                                  ? updateWidgetCfg(item.id, { hidden: false, deleted: false })
                                  : updateElement(item.id, { hidden: false })
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--wf-terminal)] hover:underline"
                            >
                              <Eye className="w-3 h-3" />
                              Show
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (item.kind === 'widget') {
                                  updateWidgetCfg(item.id, { hidden: true, deleted: true });
                                  if (selectedItem?.kind === 'widget' && selectedItem.id === item.id) {
                                    setSelectedItem(null);
                                  }
                                } else {
                                  handleDeleteElement(item.id);
                                }
                                if (hiddenItems.length <= 1) {
                                  setShowHiddenPopover(false);
                                }
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-red-400 hover:underline"
                              title={item.kind === 'widget' ? 'Remove from dashboard' : 'Delete element'}
                            >
                              <Trash2 className="w-3 h-3" />
                              Delete
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Page settings popover */}
          <div className="relative" ref={settingsRef}>
            <button
              type="button"
              onClick={() => {
                setShowSettingsPopover((v) => !v);
                setShowHiddenPopover(false);
              }}
              className={`h-7 px-2.5 inline-flex items-center gap-1.5 rounded-[3px] border text-xs whitespace-nowrap shrink-0 transition-colors ${
                showSettingsPopover
                  ? 'border-[var(--wf-terminal)] bg-[var(--wf-surface)] text-[var(--wf-text)]'
                  : 'border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
              }`}
              title="Page title, width, spacing, and default columns"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Page Settings</span>
            </button>
            {showSettingsPopover && (
              <div className="absolute right-0 top-9 z-40 w-72 p-3 rounded-md border border-[var(--wf-border-strong)] bg-[var(--wf-panel)] shadow-2xl space-y-3">
                <div className="flex items-center justify-between border-b border-[var(--wf-border)] pb-2">
                  <span className="text-xs font-semibold text-[var(--wf-text)]">Page Settings</span>
                  <button
                    type="button"
                    onClick={() => setShowSettingsPopover(false)}
                    className="text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] text-[var(--wf-text-muted)]">Title</label>
                  <input
                    type="text"
                    value={merged.title}
                    placeholder="e.g. Line 1 Monitoring"
                    onChange={(e) => commitLayout({ ...merged, title: e.target.value })}
                    className="w-full h-8 px-2 text-xs rounded-[3px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] text-[var(--wf-text-muted)]">Subtitle</label>
                  <input
                    type="text"
                    value={merged.subtitle || ''}
                    placeholder="Optional description"
                    onChange={(e) => commitLayout({ ...merged, subtitle: e.target.value })}
                    className="w-full h-8 px-2 text-xs rounded-[3px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="block text-[11px] text-[var(--wf-text-muted)]">Width</label>
                    <select
                      value={merged.maxWidth}
                      onChange={(e) =>
                        commitLayout(
                          {
                            ...merged,
                            maxWidth: e.target.value as DashboardLayoutConfig['maxWidth'],
                          },
                          true,
                        )
                      }
                      className="w-full h-8 px-2 text-xs rounded-[3px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    >
                      <option value="standard">Standard</option>
                      <option value="wide">Wide</option>
                      <option value="full">Full width</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] text-[var(--wf-text-muted)]">Spacing</label>
                    <select
                      value={merged.gap}
                      onChange={(e) =>
                        commitLayout(
                          {
                            ...merged,
                            gap: e.target.value as DashboardLayoutConfig['gap'],
                          },
                          true,
                        )
                      }
                      className="w-full h-8 px-2 text-xs rounded-[3px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    >
                      <option value="tight">Tight</option>
                      <option value="normal">Normal</option>
                      <option value="loose">Loose</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] text-[var(--wf-text-muted)]">
                    Default Columns
                  </label>
                  <div className="grid grid-cols-4 gap-1">
                    {([1, 2, 3, 4] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => commitLayout({ ...merged, defaultColumns: n }, true)}
                        className={`h-7 rounded-[3px] text-[11px] font-mono border ${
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

                <label className="flex items-center gap-2 text-xs text-[var(--wf-text)] pt-0.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={merged.showTimestamps}
                    onChange={(e) =>
                      commitLayout({ ...merged, showTimestamps: e.target.checked }, true)
                    }
                    className="accent-[var(--wf-terminal)]"
                  />
                  <span>Show updated timestamps</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-[var(--wf-text)] pt-0.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(merged.showSidebar)}
                    onChange={(e) =>
                      commitLayout({ ...merged, showSidebar: e.target.checked }, true)
                    }
                    className="accent-[var(--wf-terminal)]"
                  />
                  <span>Show group sidebar navigation</span>
                </label>
              </div>
            )}
          </div>

          

          {/* Safe two-click reset */}
          <button
            type="button"
            onClick={() => {
              if (!confirmReset) {
                setConfirmReset(true);
                return;
              }
              commitLayout(createDefaultLayout(widgets), true);
              setSelectedItem(null);
              setConfirmReset(false);
            }}
            className={`h-7 px-2.5 inline-flex items-center gap-1.5 rounded-[3px] border text-xs whitespace-nowrap shrink-0 transition-colors ${
              confirmReset
                ? 'border-amber-500/80 bg-amber-500/15 text-amber-300 font-medium'
                : 'border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
            }`}
            title="Reset layout back to auto-grouped flow widgets"
          >
            {confirmReset ? <Check className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
            <span>{confirmReset ? 'Confirm Reset' : 'Reset'}</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void onSaveLayout(merged)}
            className="h-7 px-3 inline-flex items-center gap-1.5 rounded-[3px] bg-[var(--wf-terminal)] text-[#04140b] text-xs font-semibold hover:brightness-110 disabled:opacity-50 whitespace-nowrap shrink-0 transition-all"
            title="Save layout (Ctrl+S)"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : dirty ? 'Save Layout*' : 'Save Layout'}</span>
          </button>
        </div>
      </header>

      {/* Main 3-Zone Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Collapsible Elements Palette */}
        {paletteOpen && (
          <aside className="w-[248px] shrink-0 flex flex-col border-r border-[var(--wf-border)] bg-[var(--wf-panel)] overflow-hidden">
            <div className="p-2.5 border-b border-[var(--wf-border)] space-y-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--wf-text-subtle)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={paletteQuery}
                  onChange={(e) => setPaletteQuery(e.target.value)}
                  placeholder="Search elements..."
                  className="w-full h-8 pl-8 pr-7 text-xs rounded-[3px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)] focus:outline-none focus:border-[var(--wf-terminal)]"
                />
                {paletteQuery && (
                  <button
                    type="button"
                    onClick={() => setPaletteQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)]"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {groups.length > 0 && (
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="text-[var(--wf-text-subtle)] shrink-0">Add to</span>
                  <select
                    value={activeGroupId}
                    onChange={(e) => setActiveGroupId(e.target.value)}
                    className="flex-1 min-w-0 h-6 px-1.5 text-[11px] rounded-[3px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                    title="Target section when clicking + on an element"
                  >
                    {groups.map(({ group }) => (
                      <option key={group.id} value={group.id}>
                        {group.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto wf-scroll p-2.5 space-y-3.5">
              {filteredCatalog.length === 0 ? (
                <p className="text-xs text-[var(--wf-text-subtle)] text-center py-6">
                  No elements match &ldquo;{paletteQuery}&rdquo;
                </p>
              ) : (
                PALETTE_CATEGORIES.map((category) => {
                  const items = filteredCatalog.filter((item) => item.category === category);
                  if (items.length === 0) return null;
                  return (
                    <div key={category} className="space-y-1">
                      <h3 className="text-[10px] font-mono uppercase text-[var(--wf-text-subtle)] tracking-wide px-1">
                        {category}
                      </h3>
                      <div className="space-y-1">
                        {items.map((item) => (
                          <div
                            key={item.type}
                            draggable
                            onDragStart={() =>
                              setDragPayload({ kind: 'new', elementType: item.type })
                            }
                            onDragEnd={() => {
                              setDragPayload(null);
                              setDropTarget(null);
                            }}
                            className="group/pal flex items-center justify-between gap-2 px-2 py-1.5 rounded-[3px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] hover:border-[var(--wf-terminal)]/70 cursor-grab active:cursor-grabbing transition-colors"
                            title={`Drag to canvas or click + to add to ${activeGroupTitle}`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[var(--wf-terminal)] shrink-0">
                                {ELEMENT_ICONS[item.type]}
                              </span>
                              <div className="min-w-0">
                                <div className="text-[11.5px] font-medium text-[var(--wf-text)] truncate">
                                  {item.label}
                                </div>
                                
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleAddElement(item.type, activeGroupId)}
                              className="shrink-0 w-6 h-6 flex items-center justify-center rounded-[3px] border border-[var(--wf-border)] hover:border-[var(--wf-terminal)] hover:bg-[var(--wf-terminal)]/10 text-[var(--wf-text-muted)] hover:text-[var(--wf-terminal)] transition-colors"
                              title={`Add ${item.label} to ${activeGroupTitle}`}
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {/* Center Live WYSIWYG Canvas */}
        <main
          className="flex-1 min-w-0 overflow-y-auto wf-scroll p-5 md:p-7"
          onClick={() => setSelectedItem(null)}
        >
          <div className={`${MAX_WIDTH_CLASS[merged.maxWidth || 'wide']} mx-auto space-y-6`}>
            {/* Inline Editable Page Header */}
            <div className="border-b border-[var(--wf-border)] pb-3 space-y-0.5">
              <input
                type="text"
                value={merged.title}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => commitLayout({ ...merged, title: e.target.value })}
                placeholder="Dashboard Title"
                className="w-full bg-transparent text-lg font-semibold text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)] focus:outline-none focus:bg-[var(--wf-surface-subtle)] rounded-[3px] px-1 -mx-1 py-0.5 border border-transparent hover:border-[var(--wf-border)] focus:border-[var(--wf-terminal)] transition-colors"
              />
              <input
                type="text"
                value={merged.subtitle || ''}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => commitLayout({ ...merged, subtitle: e.target.value })}
                placeholder="Click to add subtitle — drag cards to reorder, drag corner handles to resize, click any card to edit."
                className="w-full bg-transparent text-xs text-[var(--wf-text-muted)] placeholder:text-[var(--wf-text-subtle)] focus:outline-none focus:bg-[var(--wf-surface-subtle)] rounded-[3px] px-1 -mx-1 py-0.5 border border-transparent hover:border-[var(--wf-border)] focus:border-[var(--wf-terminal)] transition-colors"
              />
            </div>

            {groups.length === 0 ? (
              <div
                onClick={(e) => e.stopPropagation()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropTarget({ groupId: '__empty__' });
                }}
                onDragLeave={() => setDropTarget(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnGroup('');
                }}
                className={`p-12 rounded-lg border border-dashed text-center space-y-3 transition-colors ${
                  dropTarget?.groupId === '__empty__'
                    ? 'border-[var(--wf-terminal)] bg-[var(--wf-terminal)]/5'
                    : 'border-[var(--wf-border-strong)] bg-[var(--wf-surface-subtle)]/40'
                }`}
              >
                <p className="text-xs text-[var(--wf-text-muted)]">
                  Drag any element here to create your first section, or click below to start.
                </p>
                <button
                  type="button"
                  onClick={handleAddGroup}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[3px] bg-[var(--wf-terminal)] text-[#04140b] text-xs font-semibold hover:brightness-110"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Section
                </button>
              </div>
            ) : (
              groups.map(({ group, items }, gIdx) => {
                const cols = (group.columns || merged.defaultColumns || 3) as 1 | 2 | 3 | 4;
                const isGroupDropActive =
                  dragPayload !== null && dropTarget?.groupId === group.id && !dropTarget.beforeId;
                const isActiveTarget = activeGroupId === group.id;
                const isConfirmingDelete = confirmDeleteGroupId === group.id;

                return (
                  <section
                    key={group.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveGroupId(group.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dropTarget?.groupId !== group.id || dropTarget.beforeId) {
                        setDropTarget({ groupId: group.id });
                      }
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        setDropTarget(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropOnGroup(group.id);
                    }}
                    className={`rounded-lg border transition-all space-y-3 p-3.5 ${
                      isGroupDropActive
                        ? 'border-[var(--wf-terminal)] border-dashed bg-[var(--wf-terminal)]/5'
                        : isActiveTarget
                          ? 'border-[var(--wf-border-strong)] bg-transparent'
                          : 'border-[var(--wf-border)]/70 bg-transparent hover:border-[var(--wf-border-strong)]'
                    } ${group.collapsed ? 'opacity-55' : ''}`}
                  >
                    {/* Inline Section Header Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-[var(--wf-border)]/60">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <input
                          type="text"
                          value={group.title}
                          onChange={(e) =>
                            handleUpdateGroup(group.id, { title: e.target.value })
                          }
                          aria-label="Section title"
                          className="min-w-[120px] max-w-[300px] bg-transparent text-sm font-semibold text-[var(--wf-text)] rounded-[3px] px-1.5 -mx-1.5 py-0.5 border border-transparent hover:border-[var(--wf-border)] focus:border-[var(--wf-terminal)] focus:bg-[var(--wf-surface-subtle)] focus:outline-none transition-colors"
                        />
                        <span className="text-[11px] font-mono text-[var(--wf-text-subtle)] tabular-nums shrink-0">
                          {items.length} item{items.length === 1 ? '' : 's'}
                          {group.collapsed ? ' · hidden' : ''}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveGroupId(group.id);
                            setPaletteOpen(true);
                          }}
                          className={`h-6 px-2 inline-flex items-center gap-1 rounded-[3px] border text-[11px] font-medium transition-colors ${
                            isActiveTarget && paletteOpen
                              ? 'border-[var(--wf-terminal)]/70 bg-[var(--wf-terminal)]/10 text-[var(--wf-terminal)]'
                              : 'border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:border-[var(--wf-border-strong)]'
                          }`}
                          title="Add elements into this section"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add</span>
                        </button>

                        {/* Inline 1-4 columns segmented control */}
                        <div
                          className="inline-flex items-center rounded-[3px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] p-0.5"
                          title="Columns in this section"
                        >
                          {([1, 2, 3, 4] as const).map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateGroup(group.id, { columns: n }, true);
                              }}
                              className={`w-5 h-5 text-[10.5px] font-mono rounded-[2px] transition-colors ${
                                cols === n
                                  ? 'bg-[var(--wf-terminal)] text-[#04140b] font-semibold'
                                  : 'text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
                              }`}
                            >
                              {n}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-0.5 pl-0.5 border-l border-[var(--wf-border)]">
                          <button
                            type="button"
                            disabled={gIdx === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveGroup(gIdx, -1);
                            }}
                            className="w-6 h-6 inline-flex items-center justify-center rounded-[3px] text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)] disabled:opacity-25 disabled:pointer-events-none"
                            title="Move section up"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={gIdx === groups.length - 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveGroup(gIdx, 1);
                            }}
                            className="w-6 h-6 inline-flex items-center justify-center rounded-[3px] text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)] disabled:opacity-25 disabled:pointer-events-none"
                            title="Move section down"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleUpdateGroup(group.id, { collapsed: !group.collapsed }, true);
                            }}
                            className={`w-6 h-6 inline-flex items-center justify-center rounded-[3px] hover:bg-[var(--wf-surface)] ${
                              group.collapsed
                                ? 'text-amber-400'
                                : 'text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)]'
                            }`}
                            title={group.collapsed ? 'Show section on dashboard' : 'Hide section from dashboard'}
                          >
                            {group.collapsed ? (
                              <Eye className="w-3 h-3" />
                            ) : (
                              <EyeOff className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={groups.length <= 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isConfirmingDelete) {
                                handleDeleteGroup(group.id);
                              } else {
                                setConfirmDeleteGroupId(group.id);
                              }
                            }}
                            className={`h-6 px-1.5 inline-flex items-center justify-center rounded-[3px] text-[10.5px] font-medium disabled:opacity-25 disabled:pointer-events-none transition-colors ${
                              isConfirmingDelete
                                ? 'bg-red-500/20 text-red-300 border border-red-500/50'
                                : 'text-[var(--wf-text-subtle)] hover:text-red-400 hover:bg-[var(--wf-surface)]'
                            }`}
                            title="Delete section (items move to first section)"
                          >
                            {isConfirmingDelete ? 'Delete?' : <Trash2 className="w-3 h-3" />}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Live WYSIWYG Cards Grid */}
                    {items.length === 0 ? (
                      <div className="py-10 text-center text-xs text-[var(--wf-text-subtle)] border border-dashed border-[var(--wf-border)] rounded-md">
                        Drag an element from the left palette or click{' '}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveGroupId(group.id);
                            setPaletteOpen(true);
                          }}
                          className="text-[var(--wf-terminal)] hover:underline font-medium"
                        >
                          + Add
                        </button>{' '}
                        to populate this section.
                      </div>
                    ) : (
                      <div
                        ref={(el) => {
                          gridRefs.current[group.id] = el;
                        }}
                        className={`grid ${GRID_COLS_CLASS[cols]} ${GAP_CLASS[merged.gap || 'normal']}`}
                      >
                        {items.map((item: ResolvedDashboardItem) => {
                          const isWidget = item.kind === 'widget';
                          const spanVal = isWidget
                            ? item.cfg.colSpan || 1
                            : item.element.colSpan || 1;
                          const span = Math.min(spanVal, cols) as 1 | 2 | 3 | 4;
                          const rowHeight = isWidget
                            ? item.cfg.rowHeight || 'normal'
                            : item.element.rowHeight || 'normal';
                          const selected =
                            selectedItem?.kind === item.kind && selectedItem.id === item.id;
                          const isBeingDragged =
                            dragPayload?.kind === 'move' &&
                            dragPayload.itemKind === item.kind &&
                            dragPayload.id === item.id;
                          const isDropBefore =
                            dragPayload !== null &&
                            !isBeingDragged &&
                            dropTarget?.groupId === group.id &&
                            dropTarget.beforeId === item.id;
                          const isResizingThis =
                            resizing?.kind === item.kind && resizing.id === item.id;
                          const boundText = !isWidget
                            ? bindingLabel(item.element, tabs, widgets)
                            : null;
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
                              draggable={!resizing}
                              onDragStart={() =>
                                setDragPayload({ kind: 'move', itemKind: item.kind, id: item.id })
                              }
                              onDragEnd={() => {
                                setDragPayload(null);
                                setDropTarget(null);
                              }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (
                                  dropTarget?.groupId !== group.id ||
                                  dropTarget.beforeId !== item.id
                                ) {
                                  setDropTarget({ groupId: group.id, beforeId: item.id });
                                }
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                handleDropOnGroup(group.id, item.id);
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveGroupId(group.id);
                                setSelectedItem({ kind: item.kind, id: item.id });
                              }}
                              className={`${COL_SPAN_CLASS[span]} group/card relative rounded-lg transition-all cursor-pointer ${
                                selected
                                  ? 'ring-2 ring-[var(--wf-terminal)] shadow-lg shadow-black/25'
                                  : 'hover:ring-1 hover:ring-[var(--wf-border-strong)]'
                              } ${isBeingDragged ? 'opacity-35 scale-[0.98]' : ''}`}
                            >
                              {/* Glowing insertion indicator before card */}
                              {isDropBefore && (
                                <div
                                  className="pointer-events-none absolute -left-2 top-0 bottom-0 w-1 rounded-full bg-[var(--wf-terminal)] z-30 shadow-[0_0_12px_var(--wf-terminal)]"
                                  aria-hidden="true"
                                />
                              )}

                              {/* Real Live Dashboard Card Preview (non-interactive while editing) */}
                              <div className="pointer-events-none select-none h-full [&>*]:h-full">
                                <DashboardItemPreview
                                  item={item}
                                  groupTitle={group.title}
                                  context={context}
                                  widgets={widgets}
                                  showTimestamps={merged.showTimestamps}
                                />
                              </div>

                              {/* Hover / Selected Floating Action Bar */}
                              <div
                                className={`absolute top-1.5 right-1.5 z-20 flex items-center gap-0.5 p-0.5 rounded-[4px] border border-[var(--wf-border-strong)] bg-[var(--wf-panel)]/95 backdrop-blur-sm shadow-lg transition-opacity ${
                                  selected || isResizingThis
                                    ? 'opacity-100'
                                    : 'opacity-0 group-hover/card:opacity-100'
                                }`}
                              >
                                <span
                                  className="w-6 h-6 inline-flex items-center justify-center text-[var(--wf-text-subtle)] cursor-grab active:cursor-grabbing"
                                  title="Drag to reorder"
                                >
                                  <GripVertical className="w-3.5 h-3.5" />
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedItem({ kind: item.kind, id: item.id });
                                  }}
                                  className="w-6 h-6 inline-flex items-center justify-center rounded-[3px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)]"
                                  title="Edit properties & bindings"
                                >
                                  <SlidersHorizontal className="w-3 h-3" />
                                </button>
                                {!isWidget && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDuplicateElement(item.id);
                                    }}
                                    className="w-6 h-6 inline-flex items-center justify-center rounded-[3px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)]"
                                    title="Duplicate element"
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (isWidget) updateWidgetCfg(item.id, { hidden: true });
                                    else updateElement(item.id, { hidden: true });
                                    if (selected) setSelectedItem(null);
                                  }}
                                  className="w-6 h-6 inline-flex items-center justify-center rounded-[3px] text-[var(--wf-text-muted)] hover:text-amber-400 hover:bg-[var(--wf-surface)]"
                                  title="Hide from dashboard"
                                >
                                  <EyeOff className="w-3 h-3" />
                                </button>
                                {!isWidget && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteElement(item.id);
                                    }}
                                    className="w-6 h-6 inline-flex items-center justify-center rounded-[3px] text-[var(--wf-text-muted)] hover:text-red-400 hover:bg-[var(--wf-surface)]"
                                    title="Delete element"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>

                              {/* Subtle Binding Indicator (only when bound, shown on hover/select) */}
                              {(boundText || writeText) && (
                                <div
                                  className={`pointer-events-none absolute bottom-2 left-2 z-20 flex flex-wrap items-center gap-1.5 px-1.5 py-0.5 rounded-[3px] border border-[var(--wf-border)] bg-[var(--wf-panel)]/95 text-[10px] font-mono max-w-[calc(100%-36px)] transition-opacity ${
                                    selected
                                      ? 'opacity-100'
                                      : 'opacity-0 group-hover/card:opacity-100'
                                  }`}
                                >
                                  {boundText && (
                                    <span className="inline-flex items-center gap-1 text-[var(--wf-terminal)] truncate">
                                      <Variable className="w-2.5 h-2.5 shrink-0" />
                                      {boundText}
                                    </span>
                                  )}
                                  {writeText && (
                                    <span className="text-sky-400 truncate">{writeText}</span>
                                  )}
                                </div>
                              )}

                              {/* Drag-to-Resize Corner Handle */}
                              <div
                                onPointerDown={(e) => startResize(e, group.id, cols, item)}
                                onClick={(e) => e.stopPropagation()}
                                title="Drag corner to resize width & height"
                                className={`absolute bottom-0.5 right-0.5 z-20 w-5 h-5 flex items-end justify-end p-0.5 cursor-nwse-resize rounded-br-md transition-opacity ${
                                  selected || isResizingThis
                                    ? 'opacity-100'
                                    : 'opacity-0 group-hover/card:opacity-100'
                                }`}
                              >
                                <svg
                                  viewBox="0 0 12 12"
                                  className="w-3 h-3 text-[var(--wf-terminal)]"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.75"
                                  strokeLinecap="round"
                                >
                                  <path d="M10.5 3.5L3.5 10.5" />
                                  <path d="M10.5 7.5L7.5 10.5" />
                                </svg>
                              </div>

                              {/* Live Floating Size Chip while Resizing */}
                              {isResizingThis && (
                                <div className="pointer-events-none absolute -bottom-7 right-0 z-30 px-2 py-0.5 rounded-[3px] bg-[var(--wf-terminal)] text-[#04140b] text-[10.5px] font-mono font-semibold shadow-lg whitespace-nowrap tabular-nums">
                                  {span}× · {rowHeight}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })
            )}

            {/* Quick inline + Add Section button */}
            {groups.length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleAddGroup();
                }}
                className="w-full h-10 rounded-lg border border-dashed border-[var(--wf-border-strong)] hover:border-[var(--wf-terminal)] hover:bg-[var(--wf-terminal)]/5 text-xs font-medium text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Section
              </button>
            )}
          </div>
        </main>

        {/* Slide-Over Right Properties Inspector (only open when a card is selected) */}
        {selectedItem && (
          <aside className="w-[316px] shrink-0 flex flex-col border-l border-[var(--wf-border)] bg-[var(--wf-panel)] overflow-hidden">
            <div className="h-10 shrink-0 px-3 flex items-center justify-between gap-2 border-b border-[var(--wf-border)] bg-[var(--wf-surface-subtle)]">
              <div className="flex items-center gap-1.5 min-w-0">
                {selectedElement && (
                  <span className="text-[var(--wf-terminal)] shrink-0">
                    {ELEMENT_ICONS[selectedElement.type]}
                  </span>
                )}
                <h2 className="text-[11px] font-mono uppercase text-[var(--wf-text)] truncate">
                  {selectedElement
                    ? `${selectedMeta?.label || selectedElement.type} Properties`
                    : 'Widget Properties'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="w-6 h-6 inline-flex items-center justify-center rounded-[3px] text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)] shrink-0"
                title="Close inspector (Esc)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto wf-scroll p-3 space-y-4">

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

              {selectedElement.type === 'kpi' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Default Value</label>
                      <input
                        type="text"
                        value={selectedElement.props?.staticValue ?? ''}
                        onChange={(e) => updateElementProps(selectedElement.id, { staticValue: e.target.value })}
                        placeholder="e.g. 34"
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Unit</label>
                      <input
                        type="text"
                        value={selectedElement.props?.unit ?? ''}
                        onChange={(e) => updateElementProps(selectedElement.id, { unit: e.target.value })}
                        placeholder="°C, %, ms"
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Trend Text</label>
                      <input
                        type="text"
                        value={selectedElement.props?.trend ?? ''}
                        onChange={(e) => updateElementProps(selectedElement.id, { trend: e.target.value })}
                        placeholder="+12% / nominal"
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Trend Direction</label>
                      <select
                        value={selectedElement.props?.trendDir ?? 'up'}
                        onChange={(e) =>
                          updateElementProps(selectedElement.id, {
                            trendDir: e.target.value as 'up' | 'down' | 'flat',
                          })
                        }
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      >
                        <option value="up">Up (green)</option>
                        <option value="down">Down (red)</option>
                        <option value="flat">Flat (neutral)</option>
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">Subtitle</label>
                    <input
                      type="text"
                      value={selectedElement.props?.subtitle ?? ''}
                      onChange={(e) => updateElementProps(selectedElement.id, { subtitle: e.target.value })}
                      placeholder="vs last week"
                      className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                </div>
              )}

              {selectedElement.type === 'posture_ring' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Default Score (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={selectedElement.props?.staticValue ?? '86'}
                        onChange={(e) => updateElementProps(selectedElement.id, { staticValue: e.target.value })}
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Status Label</label>
                      <input
                        type="text"
                        value={selectedElement.props?.statusLabel ?? ''}
                        onChange={(e) => updateElementProps(selectedElement.id, { statusLabel: e.target.value })}
                        placeholder="Optimal"
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">Description</label>
                    <textarea
                      rows={2}
                      value={selectedElement.props?.subtitle ?? ''}
                      onChange={(e) => updateElementProps(selectedElement.id, { subtitle: e.target.value })}
                      className="w-full p-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">Action Button Label</label>
                    <input
                      type="text"
                      value={selectedElement.props?.buttonLabel ?? ''}
                      onChange={(e) => updateElementProps(selectedElement.id, { buttonLabel: e.target.value })}
                      placeholder="View Details"
                      className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                    />
                  </div>
                </div>
              )}

              {['donut', 'map', 'alerts', 'ranked_bars', 'timeline'].includes(selectedElement.type) && (
                <div className="space-y-2">
                  {selectedElement.type === 'donut' && (
                    <div className="space-y-1">
                      <label className="block text-[10px] text-[var(--wf-text-muted)]">Center Caption</label>
                      <input
                        type="text"
                        value={selectedElement.props?.subtitle ?? 'Total'}
                        onChange={(e) => updateElementProps(selectedElement.id, { subtitle: e.target.value })}
                        className="w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                      />
                    </div>
                  )}
                  <div className="space-y-1">
                    <label className="block text-[10px] text-[var(--wf-text-muted)]">
                      Data JSON (used when unbound)
                    </label>
                    <textarea
                      rows={6}
                      value={selectedElement.props?.sampleDataText ?? '[]'}
                      onChange={(e) =>
                        updateElementProps(selectedElement.id, { sampleDataText: e.target.value })
                      }
                      className="w-full p-2 text-[11px] font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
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

            <FlowWidgetSettings
              widget={selectedWidget}
              cfg={selectedWidgetCfg}
              onChange={(patch) => updateWidgetCfg(selectedWidget.nodeId, patch)}
            />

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
            Click any card on the canvas to configure its title, variable bindings, control actions, size, and color.
          </p>
        )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
