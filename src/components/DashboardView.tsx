import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, GripVertical, LayoutGrid, Send, SlidersHorizontal } from 'lucide-react';
import type {
  ContextSnapshot,
  DashboardElementConfig,
  DashboardLayoutConfig,
  DashboardLayoutWidgetConfig,
  DashboardWidgetState,
  DebugMessage,
  FlowNode,
  RuntimeSnapshot,
} from '../types/flow';
import {
  AreaTrendCard,
  DonutDistributionCard,
  EventsTimelineCard,
  KpiStatCard,
  PostureRingCard,
  RankedBarListCard,
  RecentAlertsFeedCard,
  WorldHotspotMapCard,
  type AlertFeedItem,
  type DonutSlice,
  type MapHotspot,
  type RankedBarItem,
  type TimelineEventItem,
  type TrendPoint,
} from './OperationsWidgets';
import {
  COL_SPAN_CLASS,
  GAP_CLASS,
  GRID_COLS_CLASS,
  MAX_WIDTH_CLASS,
  ROW_HEIGHT_CLASS,
  parseSubmittedValue,
  resolveBoundValue,
  resolveDashboardGroups,
  type ResolvedDashboardItem,
} from '../utils/dashboardLayout';
import { detectMediaKind, isSafeMediaUrl, type MediaKind } from '../utils/media';
import {
  parseDashboardColumns,
  parseDashboardFormFields,
  parseDashboardOptions,
} from '../utils/dashboardParsers';
import {
  ButtonGroupWidgetCard,
  ColorPickerWidgetCard,
  DatePickerWidgetCard,
  DropdownWidgetCard,
  FormWidgetCard,
  NotificationWidgetCard,
  NumericWidgetCard,
  SliderWidgetCard,
  TableWidgetCard,
  TextInputWidgetCard,
} from './DashboardWidgetsExtra';

interface DashboardViewProps {
  widgets: DashboardWidgetState[];
  layout: DashboardLayoutConfig;
  context: ContextSnapshot;
  flows?: FlowNode[];
  debugMessages?: DebugMessage[];
  snapshot?: RuntimeSnapshot;
  onButtonClick: (nodeId: string, payload?: unknown) => void;
  onSwitchToggle: (nodeId: string, nextVal: boolean) => void;
  onTemplateSend?: (nodeId: string, payload: unknown) => void;
  onWidgetAction?: (nodeId: string, payload: unknown, event?: string) => void;
  onSetContext: (scope: 'global' | 'flow', key: string, value: unknown, flowId?: string) => void;
  editable?: boolean;
  onOpenEditor?: () => void;
  onSaveLayout?: (next: DashboardLayoutConfig) => void;
}

export function GaugeCard({
  widget,
  cfg,
}: {
  widget: DashboardWidgetState;
  cfg?: DashboardLayoutWidgetConfig;
}) {
  const title = cfg?.title?.trim() || widget.label;
  let min = cfg?.min ?? widget.min ?? 0;
  let max = cfg?.max ?? widget.max ?? 100;
  if (min >= max) [min, max] = [widget.min ?? 0, widget.max ?? 100];
  const unit = cfg?.unit ?? widget.unit ?? '';
  const num = Number(widget.value);
  const valid = !Number.isNaN(num) && widget.value !== null && widget.value !== undefined;
  const clamped = valid ? Math.max(min, Math.min(max, num)) : min;
  const ratio = (clamped - min) / (max - min || 1);
  const angle = -135 + ratio * 270;
  const radius = 58;
  const cx = 80;
  const cy = 78;
  const arcLen = Math.PI * radius * 1.5;
  const strokeOffset = arcLen * (1 - ratio);
  const hasThresholds = cfg?.warnAt !== undefined || cfg?.critAt !== undefined;
  const strokeColor = hasThresholds
    ? cfg?.critAt !== undefined && num >= cfg.critAt
      ? '#dc2626'
      : cfg?.warnAt !== undefined && num >= cfg.warnAt
      ? '#d97706'
      : cfg?.accentColor || '#0d9488'
    : cfg?.accentColor || (ratio > 0.72 ? '#dc2626' : ratio > 0.5 ? '#d97706' : '#0d9488');

  return (
    <div
      className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col items-center justify-between h-full ${
        ROW_HEIGHT_CLASS[cfg?.rowHeight || 'normal']
      }`}
    >
      <div className="w-full flex items-center justify-between text-xs text-[var(--wf-text-muted)] mb-2">
        <span className="font-medium truncate">{title}</span>
        <span className="font-mono text-[10.5px] text-[var(--wf-text-subtle)] tabular-nums">
          {min}–{max}{unit}
        </span>
      </div>
      <svg viewBox="0 0 160 120" className="w-44 h-32">
        <g transform={`rotate(-225 ${cx} ${cy})`}>
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="var(--wf-border)"
            strokeWidth={10}
            strokeDasharray={`${arcLen} 400`}
            strokeLinecap="round"
          />
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={10}
            strokeDasharray={`${arcLen} 400`}
            strokeDashoffset={strokeOffset}
            strokeLinecap="round"
            style={{ transition: 'stroke-dashoffset 220ms ease-out' }}
          />
        </g>
        <g transform={`rotate(${angle} ${cx} ${cy})`} style={{ transition: 'transform 220ms ease-out' }}>
          <line x1={cx} y1={cy} x2={cx} y2={cy - 42} stroke="var(--wf-text)" strokeWidth={2.5} strokeLinecap="round" />
          <circle cx={cx} cy={cy} r={4} fill="var(--wf-text)" />
        </g>
        <text
          x={cx}
          y={108}
          textAnchor="middle"
          fill="var(--wf-text)"
          className="font-mono font-semibold text-[18px]"
        >
          {valid ? `${num.toFixed(1)}${unit}` : '—'}
        </text>
      </svg>
    </div>
  );
}

export function ChartCard({
  widget,
  cfg,
}: {
  widget: DashboardWidgetState;
  cfg?: DashboardLayoutWidgetConfig;
}) {
  const title = cfg?.title?.trim() || widget.label;
  const history = widget.history || [];
  const W = 420;
  const H = 150;
  const pad = 20;
  const lineColor = cfg?.accentColor || '#0d9488';

  const stats = useMemo(() => {
    if (history.length === 0) return { min: 0, max: 100, avg: 0, last: null };
    const vals = history.map((p) => p.v);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return { min, max, avg, last: vals[vals.length - 1] };
  }, [history]);

  const points = useMemo(() => {
    if (history.length === 0) return '';
    let lo = cfg?.min ?? stats.min;
    let hi = cfg?.max ?? stats.max;
    // A flat or inverted range is drawn around the middle instead of on the edge
    if (lo >= hi) [lo, hi] = [stats.min - 1, stats.max + 1];
    return history
      .map((pt, idx) => {
        const x = pad + (history.length === 1 ? (W - pad * 2) / 2 : (idx / (history.length - 1)) * (W - pad * 2));
        const ratio = Math.max(0, Math.min(1, (pt.v - lo) / (hi - lo)));
        const y = H - pad - ratio * (H - pad * 2);
        return `${x},${y}`;
      })
      .join(' ');
  }, [history, stats, cfg?.min, cfg?.max]);

  return (
    <div
      className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col h-full ${
        ROW_HEIGHT_CLASS[cfg?.rowHeight || 'normal']
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-3">
        <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate max-w-full">{title}</span>
        <div className="flex items-center gap-2.5 font-mono text-[10.5px] text-[var(--wf-text-subtle)] tabular-nums shrink-0">
          {cfg?.showStats !== false && (
            <>
              <span>min {history.length ? stats.min.toFixed(1) : '—'}</span>
              <span>avg {history.length ? stats.avg.toFixed(1) : '—'}</span>
              <span>max {history.length ? stats.max.toFixed(1) : '—'}</span>
            </>
          )}
          {stats.last !== null && (
            <span className="text-[var(--wf-text)] font-semibold">
              {stats.last.toFixed(1)}{cfg?.unit ?? widget.unit ?? ''}
            </span>
          )}
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center min-h-[120px]">
        {history.length === 0 ? (
          <p className="text-xs text-[var(--wf-text-subtle)]">Waiting for numeric samples.</p>
        ) : (
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-36">
            {[0.25, 0.5, 0.75].map((r) => (
              <line
                key={r}
                x1={pad}
                x2={W - pad}
                y1={pad + r * (H - pad * 2)}
                y2={pad + r * (H - pad * 2)}
                stroke="var(--wf-border)"
                strokeDasharray="3 3"
              />
            ))}
            <polyline
              fill="none"
              stroke={lineColor}
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={points}
            />
            {history.length === 1 && (
              <circle cx={Number(points.split(',')[0])} cy={Number(points.split(',')[1])} r={4} fill={lineColor} />
            )}
          </svg>
        )}
      </div>
    </div>
  );
}

export function InputElementCard({
  element,
  value,
  rowHeightClass,
  onSubmit,
}: {
  element: DashboardElementConfig;
  value: unknown;
  rowHeightClass: string;
  onSubmit: (val: unknown) => void;
}) {
  const [draft, setDraft] = useState(value === undefined || value === null ? '' : String(value));
  const inputType = element.props?.inputType || 'text';

  useEffect(() => {
    if (value !== undefined && value !== null) {
      setDraft(String(value));
    }
  }, [value]);

  const send = () => {
    onSubmit(parseSubmittedValue(draft, inputType));
  };

  return (
    <div
      className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${rowHeightClass}`}
    >
      <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
        {element.title || 'Input'}
      </span>
      <div className="flex items-center gap-2">
        <input
          type={inputType}
          value={draft}
          placeholder={element.props?.placeholder || 'Enter value...'}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
          className="flex-1 min-w-0 h-9 px-2.5 text-xs font-mono rounded-[3px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
        />
        <button
          type="button"
          onClick={send}
          className="shrink-0 h-9 px-3 rounded-[3px] text-xs font-semibold text-white bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] inline-flex items-center gap-1"
          style={element.accentColor ? { backgroundColor: element.accentColor } : undefined}
        >
          <Send className="w-3 h-3" />
          Send
        </button>
      </div>
    </div>
  );
}

export function formatDisplayNumber(val: unknown, decimals = 1, unit = ''): string {
  if (val === null || val === undefined || val === '') return '—';
  const num = Number(val);
  if (!Number.isNaN(num) && Number.isFinite(num)) {
    const d = Math.max(0, Math.min(6, Math.round(decimals)));
    return `${num.toFixed(d)}${unit}`;
  }
  return typeof val === 'object' ? JSON.stringify(val) : `${String(val)}${unit}`;
}

export function TemplateCard({
  id,
  title,
  html,
  value,
  height = 220,
  badge,
  error,
  accentColor,
  onSend,
}: {
  id: string;
  title: string;
  html: string;
  value: unknown;
  height?: number;
  badge?: string;
  error?: string;
  accentColor?: string;
  onSend?: (payload: unknown) => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const safeId = JSON.stringify(id);

  const srcDoc = useMemo(() => {
    const bridge = `<script>
(function () {
  var _fcId = ${safeId};
  window.send = function (payload) {
    parent.postMessage({ type: 'nodesyntax:send', id: _fcId, payload: payload }, '*');
  };
})();
</script>`;
    return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:transparent;color:#e2e8f0;font-family:system-ui,-apple-system,sans-serif;}</style>${bridge}</head><body>${html || ''}</body></html>`;
  }, [html, safeId]);

  useEffect(() => {
    if (!onSend) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data as { type?: string; id?: string; payload?: unknown } | null;
      if (data && data.type === 'nodesyntax:send' && data.id === id) {
        onSend(data.payload);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [id, onSend]);

  const pushValue = () => {
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'nodesyntax:msg', payload: value },
      '*',
    );
  };

  useEffect(() => {
    pushValue();
  });

  const frameHeight = Math.max(80, Math.min(900, Number(height) || 220));

  return (
    <div
      className="rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col overflow-hidden h-full"
      style={accentColor ? { borderColor: accentColor } : undefined}
    >
      <div className="px-4 py-2 border-b border-[var(--wf-border)] flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">{title}</span>
        {badge && (
          <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--wf-text-subtle)] shrink-0">
            {badge}
          </span>
        )}
      </div>
      {error ? (
        <div className="p-4 text-xs text-red-400 font-mono whitespace-pre-wrap break-words">
          {error}
        </div>
      ) : (
        <iframe
          ref={iframeRef}
          title={title}
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          onLoad={pushValue}
          style={{ height: `${frameHeight}px` }}
          className="w-full border-0 bg-transparent"
        />
      )}
    </div>
  );
}

export function MediaCard({
  title,
  url,
  mediaType = 'auto',
  fit = 'contain',
  height = 260,
  controls = true,
  autoplay = false,
  loop = false,
  muted = true,
  caption,
  error,
  accentColor,
}: {
  title: string;
  url?: string;
  mediaType?: MediaKind;
  fit?: 'contain' | 'cover' | 'fill';
  height?: number;
  controls?: boolean;
  autoplay?: boolean;
  loop?: boolean;
  muted?: boolean;
  caption?: string;
  error?: string;
  accentColor?: string;
}) {
  const safe = isSafeMediaUrl(url);
  const trimmed = (url || '').trim();
  const kind = safe ? detectMediaKind(trimmed, mediaType) : 'image';
  const frameHeight = Math.max(100, Math.min(900, Number(height) || 260));
  const fitClass =
    fit === 'cover' ? 'object-cover' : fit === 'fill' ? 'object-fill' : 'object-contain';

  return (
    <div
      className="rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col overflow-hidden h-full"
      style={accentColor ? { borderColor: accentColor } : undefined}
    >
      <div className="px-4 py-2 border-b border-[var(--wf-border)] flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">{title}</span>
        {safe && (
          <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--wf-text-subtle)] shrink-0">
            {kind}
          </span>
        )}
      </div>
      <div
        className="flex-1 flex items-center justify-center bg-[var(--wf-surface-subtle)]/40 overflow-hidden p-2"
        style={{ minHeight: kind === 'audio' ? 96 : frameHeight }}
      >
        {error ? (
          <p className="text-xs text-red-400 font-mono text-center px-3">{error}</p>
        ) : !safe ? (
          <p className="text-xs text-[var(--wf-text-subtle)] text-center px-4">
            Upload a file or provide an HTTP(S) URL for an image, GIF, video, audio, SVG, or PDF.
          </p>
        ) : kind === 'video' ? (
          <video
            src={trimmed}
            controls={controls}
            autoPlay={autoplay}
            loop={loop}
            muted={muted}
            playsInline
            style={{ maxHeight: frameHeight }}
            className={`w-full rounded-[2px] ${fitClass}`}
          />
        ) : kind === 'audio' ? (
          <audio src={trimmed} controls={controls} autoPlay={autoplay} loop={loop} className="w-full max-w-md" />
        ) : kind === 'pdf' ? (
          <iframe
            src={trimmed}
            title={title}
            sandbox=""
            style={{ height: frameHeight }}
            className="w-full border-0 rounded-[2px] bg-white"
          />
        ) : (
          <img
            src={trimmed}
            alt={caption || title || 'Dashboard media'}
            style={{ maxHeight: frameHeight }}
            className={`w-full rounded-[2px] ${fitClass}`}
          />
        )}
      </div>
      {caption && (
        <div className="px-4 py-2 border-t border-[var(--wf-border)] text-[11px] text-[var(--wf-text-muted)]">
          {caption}
        </div>
      )}
    </div>
  );
}

export function DashboardView({
  widgets,
  layout,
  context,
  flows = [],
  debugMessages = [],
  snapshot,
  onButtonClick,
  onSwitchToggle,
  onTemplateSend,
  onWidgetAction,
  onSetContext,
  editable = true,
  onOpenEditor,
  onSaveLayout,
}: DashboardViewProps) {
  const [activeGroupId, setActiveGroupId] = useState<string>('all');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ groupId: string; itemKey?: string } | null>(null);
  const { groups } = useMemo(
    () => resolveDashboardGroups(layout, widgets, false),
    [layout, widgets],
  );

  // Track rolling history for custom chart elements bound to global/flow context
  const historyRef = useRef<Record<string, Array<{ t: number; v: number }>>>({});
  const elements = layout.elements || [];
  useEffect(() => {
    const now = Date.now();
    for (const el of elements) {
      if (el.type !== 'chart') continue;
      if (el.binding?.source !== 'global' && el.binding?.source !== 'flow') continue;
      const { value } = resolveBoundValue(el, context, widgets);
      const num = Number(value);
      if (value === undefined || value === null || Number.isNaN(num) || !Number.isFinite(num)) continue;
      const arr = historyRef.current[el.id] || [];
      if (arr.length === 0 || arr[arr.length - 1].v !== num || now - arr[arr.length - 1].t > 1500) {
        historyRef.current[el.id] = [...arr.slice(-59), { t: now, v: num }];
      }
    }
  }, [context, elements, widgets]);

  const dispatchElementAction = (el: DashboardElementConfig, value: unknown) => {
    const action = el.action;
    if (!action) return;
    if ((action.writeTarget === 'global' || action.writeTarget === 'flow') && action.writeKey?.trim()) {
      onSetContext(action.writeTarget, action.writeKey.trim(), value, action.writeFlowId);
    }
    if (action.triggerNodeId) {
      onButtonClick(action.triggerNodeId, value);
    }
  };

  const visibleGroups = groups.filter((g) => !g.group.collapsed && (g.items.length > 0 || Boolean(onSaveLayout)));
  const displayedGroups =
    layout.showSidebar && activeGroupId !== 'all'
      ? visibleGroups.filter((g) => g.group.id === activeGroupId)
      : visibleGroups;

  const canDrag = Boolean(onSaveLayout) && editable;

  const handleDropItem = (targetGroupId: string, beforeItemKey?: string) => {
    if (!onSaveLayout || !dragKey) return;
    if (dragKey === beforeItemKey) {
      setDragKey(null);
      setDropTarget(null);
      return;
    }

    const keysByGroup = new Map<string, string[]>();
    for (const { group, items: gItems } of groups) {
      keysByGroup.set(
        group.id,
        gItems
          .map((it) => (it.kind === 'widget' ? `w:${it.widget.nodeId}` : `e:${it.element.id}`))
          .filter((k) => k !== dragKey),
      );
    }

    const targetList = keysByGroup.get(targetGroupId) || [];
    const insertIdx = beforeItemKey ? targetList.indexOf(beforeItemKey) : -1;
    if (insertIdx >= 0) {
      targetList.splice(insertIdx, 0, dragKey);
    } else {
      targetList.push(dragKey);
    }
    keysByGroup.set(targetGroupId, targetList);

    const nextWidgets: Record<string, DashboardLayoutWidgetConfig> = { ...layout.widgets };
    const nextElements = (layout.elements || []).map((el) => ({ ...el }));
    const elementMap = new Map(nextElements.map((el) => [el.id, el]));

    // Ensure every widget currently in groups has a config record before updating order/groupId
    for (const { items: gItems } of groups) {
      for (const it of gItems) {
        if (it.kind === 'widget' && !nextWidgets[it.widget.nodeId]) {
          nextWidgets[it.widget.nodeId] = { ...it.cfg };
        }
      }
    }

    for (const [groupId, orderedKeys] of keysByGroup.entries()) {
      orderedKeys.forEach((key, idx) => {
        if (key.startsWith('w:')) {
          const nodeId = key.slice(2);
          if (nextWidgets[nodeId]) {
            nextWidgets[nodeId] = { ...nextWidgets[nodeId], groupId, order: idx };
          }
        } else if (key.startsWith('e:')) {
          const elId = key.slice(2);
          const el = elementMap.get(elId);
          if (el) {
            el.groupId = groupId;
            el.order = idx;
          }
        }
      });
    }

    const existingGroupIds = new Set(layout.groups.map((g) => g.id));
    const nextGroups = existingGroupIds.has(targetGroupId)
      ? layout.groups
      : [
          ...layout.groups,
          ...groups
            .filter((g) => g.group.id === targetGroupId)
            .map((g) => ({ ...g.group })),
        ];

    onSaveLayout({
      ...layout,
      groups: nextGroups,
      widgets: nextWidgets,
      elements: nextElements,
    });
    setDragKey(null);
    setDropTarget(null);
  };
  const totalItems = widgets.length + elements.length;

  useEffect(() => {
    if (activeGroupId !== 'all' && !visibleGroups.some((g) => g.group.id === activeGroupId)) {
      setActiveGroupId('all');
    }
  }, [activeGroupId, visibleGroups]);

  const parseJsonList = <T,>(raw: unknown, fallbackText?: string): T[] => {
    if (Array.isArray(raw)) return raw as T[];
    if (typeof raw === 'string' && raw.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as T[];
      } catch {
        // fall through to sampleDataText
      }
    }
    if (fallbackText) {
      try {
        const parsed = JSON.parse(fallbackText);
        if (Array.isArray(parsed)) return parsed as T[];
      } catch {
        return [];
      }
    }
    return [];
  };

  if (totalItems === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 bg-[#000000]">
        <div className="text-center max-w-md space-y-3">
          <h2 className="text-base font-semibold text-[var(--wf-text)]">Loading Operations Hub...</h2>
          {onOpenEditor && (
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                disabled={!editable}
                onClick={() => {
                  if (editable) onOpenEditor();
                }}
                title={editable ? 'Edit dashboard layout' : 'Stop runtime to edit layout'}
                className={`inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[3px] border text-xs font-medium transition-colors ${
                  editable
                    ? 'border-[var(--wf-terminal)] bg-[var(--wf-surface)] text-[var(--wf-text)] hover:brightness-110'
                    : 'border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text-muted)] opacity-45 cursor-not-allowed'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Edit Layout
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const headerActions = (
    <div className="flex items-center gap-2 shrink-0">
      {onOpenEditor && (
        <button
          type="button"
          disabled={!editable}
          onClick={() => {
            if (editable) onOpenEditor();
          }}
          title={editable ? 'Edit dashboard layout' : 'Stop runtime to edit layout'}
          className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-xs font-medium transition-colors ${
            editable
              ? 'border-[#24242b] bg-[#0c0c0e] hover:border-blue-500/60 text-zinc-200'
              : 'border-[#1d1d22] bg-[#0c0c0e] text-zinc-500 opacity-45 cursor-not-allowed'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Edit Layout
        </button>
      )}
    </div>
  );

  const mainGrid = (
    <div className="flex-1 overflow-y-auto wf-scroll bg-[#000000] p-5 lg:p-6">
      <div className={`${MAX_WIDTH_CLASS[layout.maxWidth || 'full']} mx-auto space-y-6`}>
        <div className="flex items-start justify-between gap-4 border-b border-[#1a1a1f] pb-3">
          <div>
            <h1 className="text-lg font-semibold text-zinc-100">
              {layout.title || 'Operations Hub'}
            </h1>
            {layout.subtitle && (
              <p className="text-xs text-zinc-400 mt-0.5">{layout.subtitle}</p>
            )}
          </div>
          {headerActions}
        </div>

        {displayedGroups.length === 0 ? (
          <div className="text-center py-12 text-xs text-[var(--wf-text-muted)]">
            All items are currently hidden or inside collapsed groups. Click <strong>Edit Layout</strong> to restore them.
          </div>
        ) : (
          <div className="space-y-6">
          {displayedGroups.map(({ group, items }) => {
            const cols = group.columns || layout.defaultColumns || 3;
            return (
              <section key={group.id} className="space-y-4">
                <h2 className="text-sm font-semibold text-[var(--wf-text)] border-b border-[var(--wf-border)] pb-2">
                  {group.title}
                </h2>
                <div
                  onDragOver={(e) => {
                    if (!canDrag || !dragKey) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dropTarget?.groupId !== group.id || dropTarget?.itemKey) {
                      setDropTarget({ groupId: group.id });
                    }
                  }}
                  onDrop={(e) => {
                    if (!canDrag || !dragKey) return;
                    e.preventDefault();
                    handleDropItem(group.id);
                  }}
                  className={`grid ${GRID_COLS_CLASS[cols]} ${GAP_CLASS[layout.gap || 'normal']} min-h-[72px] rounded-lg transition-colors ${
                    dragKey && dropTarget?.groupId === group.id && !dropTarget.itemKey
                      ? 'ring-1 ring-blue-500/60 bg-blue-500/[0.04]'
                      : ''
                  }`}
                >
                  {items.length === 0 && (
                    <div className="col-span-full flex items-center justify-center min-h-[72px] rounded-lg border border-dashed border-[#24242b] text-xs text-zinc-500">
                      Drag elements here or click Edit Layout to add widgets
                    </div>
                  )}
                  {items.map((item) => {
                    const itemKey =
                      item.kind === 'widget' ? `w:${item.widget.nodeId}` : `e:${item.element.id}`;
                    const outerSpan = Math.min(
                      (item.kind === 'widget' ? item.cfg.colSpan : item.element.colSpan) || 1,
                      cols,
                    ) as 1 | 2 | 3 | 4;
                    const isDragging = dragKey === itemKey;
                    const isOverItem =
                      Boolean(dragKey) &&
                      dragKey !== itemKey &&
                      dropTarget?.groupId === group.id &&
                      dropTarget?.itemKey === itemKey;
                    const cardNode = (() => {
                    if (item.kind === 'widget') {
                      const { widget: w, cfg } = item;
                      const title = cfg.title?.trim() || w.label;
                      const wrapperClass = 'h-full';

                      if (w.type === 'ui_gauge') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <GaugeCard widget={w} cfg={cfg} />
                          </div>
                        );
                      }
                      if (w.type === 'ui_chart') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <ChartCard widget={w} cfg={cfg} />
                          </div>
                        );
                      }
                      if (w.type === 'ui_text') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <div
                              className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between h-full ${
                                ROW_HEIGHT_CLASS[cfg.rowHeight || 'normal']
                              }`}
                            >
                              <span className="text-xs font-medium text-[var(--wf-text-muted)]">{title}</span>
                              <p
                                className="text-sm font-medium text-[var(--wf-text)] mt-3 break-words"
                                style={cfg.accentColor ? { color: cfg.accentColor } : undefined}
                              >
                                {w.value === null || w.value === undefined
                                  ? '—'
                                  : typeof w.value === 'object'
                                  ? JSON.stringify(w.value)
                                  : String(w.value)}
                              </p>
                              {layout.showTimestamps && w.updatedAt && (
                                <span className="text-[10.5px] font-mono text-[var(--wf-text-subtle)] mt-2 tabular-nums">
                                  Updated {new Date(w.updatedAt).toLocaleTimeString()}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      }
                      if (w.type === 'ui_button') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <div
                              className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${
                                ROW_HEIGHT_CLASS[cfg.rowHeight || 'normal']
                              }`}
                            >
                              <span className="text-xs font-medium text-[var(--wf-text-muted)]">{title}</span>
                              <button
                                type="button"
                                onClick={() => onButtonClick(w.nodeId)}
                                className="h-10 px-4 rounded-md text-xs font-semibold text-white bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] active:scale-[0.98] transition-all"
                                style={cfg.accentColor ? { backgroundColor: cfg.accentColor } : undefined}
                              >
                                {cfg.buttonLabel || title}
                              </button>
                            </div>
                          </div>
                        );
                      }
                      if (w.type === 'ui_template') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <TemplateCard
                              id={w.nodeId}
                              title={title}
                              html={w.html || ''}
                              value={w.value}
                              height={w.height}
                              badge={w.templateLanguage === 'csharp' ? 'C#' : 'HTML'}
                              error={w.error}
                              accentColor={cfg.accentColor}
                              onSend={
                                onTemplateSend
                                  ? (payload) => onTemplateSend(w.nodeId, payload)
                                  : undefined
                              }
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_media') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <MediaCard
                              title={title}
                              url={w.mediaUrl}
                              mediaType={w.mediaType}
                              fit={w.fit}
                              height={w.height}
                              controls={w.controls}
                              autoplay={w.autoplay}
                              loop={w.loop}
                              muted={w.muted}
                              caption={w.caption}
                              error={w.error}
                              accentColor={cfg.accentColor}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_table') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <TableWidgetCard
                              title={title}
                              data={w.value}
                              columns={w.columns}
                              pageSize={w.pageSize}
                              searchable={w.searchable}
                              showExport={w.showExport}
                              height={w.height}
                              accentColor={cfg.accentColor}
                              rowHeightClass={ROW_HEIGHT_CLASS[cfg.rowHeight || 'normal']}
                              onRowClick={(row) => onWidgetAction?.(w.nodeId, row, 'row_click')}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_form') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <FormWidgetCard
                              title={title}
                              fields={w.formFields || []}
                              value={w.value}
                              submitLabel={w.submitLabel}
                              cancelLabel={w.cancelLabel}
                              accentColor={cfg.accentColor}
                              rowHeightClass={ROW_HEIGHT_CLASS[cfg.rowHeight || 'normal']}
                              onSubmit={(data) => onWidgetAction?.(w.nodeId, data, 'submit')}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_dropdown') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <DropdownWidgetCard
                              title={title}
                              options={w.options || []}
                              value={w.value}
                              placeholder={w.placeholder}
                              accentColor={cfg.accentColor}
                              rowHeightClass={ROW_HEIGHT_CLASS[cfg.rowHeight || 'normal']}
                              onChange={(val) => onWidgetAction?.(w.nodeId, val, 'change')}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_numeric') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <NumericWidgetCard
                              title={title}
                              value={w.value}
                              min={w.min}
                              max={w.max}
                              step={w.step}
                              unit={w.unit}
                              accentColor={cfg.accentColor}
                              rowHeightClass={ROW_HEIGHT_CLASS[cfg.rowHeight || 'normal']}
                              onChange={(val) => onWidgetAction?.(w.nodeId, val, 'change')}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_slider') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <SliderWidgetCard
                              title={title}
                              value={w.value}
                              min={w.min}
                              max={w.max}
                              step={w.step}
                              unit={w.unit}
                              accentColor={cfg.accentColor}
                              rowHeightClass={ROW_HEIGHT_CLASS[cfg.rowHeight || 'normal']}
                              onChange={(val) => onWidgetAction?.(w.nodeId, val, 'change')}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_text_input') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <TextInputWidgetCard
                              title={title}
                              value={w.value}
                              inputType={w.inputType}
                              placeholder={w.placeholder}
                              accentColor={cfg.accentColor}
                              rowHeightClass={ROW_HEIGHT_CLASS[cfg.rowHeight || 'normal']}
                              onSubmit={(val) => onWidgetAction?.(w.nodeId, val, 'submit')}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_date_picker') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <DatePickerWidgetCard
                              title={title}
                              value={w.value}
                              rowHeightClass={ROW_HEIGHT_CLASS[cfg.rowHeight || 'normal']}
                              onChange={(val) => onWidgetAction?.(w.nodeId, val, 'change')}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_colour_picker') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <ColorPickerWidgetCard
                              title={title}
                              value={w.value}
                              rowHeightClass={ROW_HEIGHT_CLASS[cfg.rowHeight || 'normal']}
                              onChange={(val) => onWidgetAction?.(w.nodeId, val, 'change')}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_button_group') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <ButtonGroupWidgetCard
                              title={title}
                              options={w.options || []}
                              value={w.value}
                              accentColor={cfg.accentColor}
                              rowHeightClass={ROW_HEIGHT_CLASS[cfg.rowHeight || 'normal']}
                              onChange={(val) => onWidgetAction?.(w.nodeId, val, 'change')}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_toast') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <NotificationWidgetCard
                              title={title}
                              message={w.value}
                              caption={w.caption}
                              severity={w.severity}
                              updatedAt={w.updatedAt}
                              rowHeightClass={ROW_HEIGHT_CLASS[cfg.rowHeight || 'normal']}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_kpi') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <KpiStatCard
                              title={title}
                              value={w.value === null || w.value === undefined ? '—' : String(w.value)}
                              unit={w.unit}
                              trend={w.trend}
                              trendDir={w.trendDir}
                              subtitle={w.subtitle}
                              accentColor={cfg.accentColor || w.color || '#3b82f6'}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_donut') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <DonutDistributionCard
                              title={title}
                              slices={Array.isArray(w.value) ? (w.value as DonutSlice[]) : []}
                              centerCaption={w.subtitle || 'Total'}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_ring') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <PostureRingCard
                              title={title}
                              score={Number(w.value) || 0}
                              statusLabel={w.statusLabel}
                              description={w.subtitle}
                              buttonLabel={w.buttonLabel}
                              accentColor={cfg.accentColor || w.color}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_ranked_bars') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <RankedBarListCard
                              title={title}
                              items={Array.isArray(w.value) ? (w.value as RankedBarItem[]) : []}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_alerts') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <RecentAlertsFeedCard
                              title={title}
                              items={Array.isArray(w.value) ? (w.value as AlertFeedItem[]) : []}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_timeline') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <EventsTimelineCard
                              title={title}
                              events={Array.isArray(w.value) ? (w.value as TimelineEventItem[]) : []}
                            />
                          </div>
                        );
                      }
                      if (w.type === 'ui_map') {
                        return (
                          <div key={`w:${w.nodeId}`} className={wrapperClass}>
                            <WorldHotspotMapCard
                              title={title}
                              hotspots={Array.isArray(w.value) ? (w.value as MapHotspot[]) : []}
                            />
                          </div>
                        );
                      }
                      const checked = Boolean(w.value);
                      return (
                        <div key={`w:${w.nodeId}`} className={wrapperClass}>
                          <div
                            className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex items-center justify-between gap-4 h-full ${
                              ROW_HEIGHT_CLASS[cfg.rowHeight || 'normal']
                            }`}
                          >
                            <div>
                              <div className="text-xs font-medium text-[var(--wf-text-muted)]">{title}</div>
                              <div className="text-xs font-mono text-[var(--wf-text-subtle)] mt-1">
                                {checked ? cfg.onLabel || 'On' : cfg.offLabel || 'Off'}
                              </div>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={checked}
                              onClick={() => onSwitchToggle(w.nodeId, !checked)}
                              className={`w-12 h-7 rounded-full p-0.5 transition-colors ${
                                checked ? 'bg-[#0d9488]' : 'bg-[var(--wf-border-strong)]'
                              }`}
                              style={checked && cfg.accentColor ? { backgroundColor: cfg.accentColor } : undefined}
                            >
                              <span
                                className={`block w-6 h-6 rounded-full bg-white shadow-xs transition-transform ${
                                  checked ? 'translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>
                        </div>
                      );
                    }

                    // Custom user-defined Dashboard Element
                    const el = item.element;
                    const wrapperClass = 'h-full';
                    const rowHeightClass = ROW_HEIGHT_CLASS[el.rowHeight || 'normal'];
                    const bound = resolveBoundValue(el, context, widgets);
                    const unit = el.props?.unit ?? bound.unit ?? '';
                    const decimals = el.props?.decimals ?? 1;

                    if (el.type === 'heading') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <h3
                            className="text-base font-semibold text-[var(--wf-text)] pt-2 pb-1 border-b border-[var(--wf-border)]"
                            style={el.accentColor ? { color: el.accentColor } : undefined}
                          >
                            {el.title || 'Section'}
                          </h3>
                        </div>
                      );
                    }

                    if (el.type === 'divider') {
                      return (
                        <div key={`e:${el.id}`} className={`${wrapperClass} flex items-center py-2`}>
                          <div
                            className="w-full border-t border-[var(--wf-border-strong)]"
                            style={el.accentColor ? { borderColor: el.accentColor } : undefined}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'note') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <div
                            className={`p-4 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] h-full ${rowHeightClass}`}
                          >
                            {el.title && (
                              <div className="text-xs font-semibold text-[var(--wf-text)] mb-1.5">
                                {el.title}
                              </div>
                            )}
                            <p className="text-xs text-[var(--wf-text-muted)] whitespace-pre-wrap leading-relaxed">
                              {el.props?.content || ''}
                            </p>
                          </div>
                        </div>
                      );
                    }

                    if (el.type === 'image') {
                      const safeUrl = el.props?.imageUrl?.trim();
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <MediaCard
                            title={el.title || 'Image'}
                            url={safeUrl}
                            mediaType="auto"
                            fit={el.props?.fit || 'contain'}
                            height={el.props?.height || 260}
                            caption={el.props?.caption}
                            accentColor={el.accentColor}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'media') {
                      const boundUrl =
                        el.binding?.source && el.binding.source !== 'none' && typeof bound.value === 'string'
                          ? bound.value
                          : undefined;
                      const url = (boundUrl || el.props?.mediaUrl || '').trim();
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <MediaCard
                            title={el.title || 'Media'}
                            url={url}
                            mediaType={el.props?.mediaType || 'auto'}
                            fit={el.props?.fit || 'contain'}
                            height={el.props?.height || 260}
                            controls={el.props?.controls !== false}
                            autoplay={Boolean(el.props?.autoplay)}
                            loop={Boolean(el.props?.loop)}
                            muted={el.props?.muted !== false}
                            caption={el.props?.caption}
                            accentColor={el.accentColor}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'gauge') {
                      const synthWidget: DashboardWidgetState = {
                        nodeId: el.id,
                        type: 'ui_gauge',
                        label: el.title || 'Gauge',
                        group: group.title,
                        tabId: '',
                        unit,
                        min: el.props?.min ?? 0,
                        max: el.props?.max ?? 100,
                        value: bound.value,
                      };
                      const synthCfg: DashboardLayoutWidgetConfig = {
                        nodeId: el.id,
                        title: el.title,
                        rowHeight: el.rowHeight,
                        accentColor: el.accentColor,
                        order: el.order,
                      };
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <GaugeCard widget={synthWidget} cfg={synthCfg} />
                        </div>
                      );
                    }

                    if (el.type === 'chart') {
                      const chartHistory =
                        el.binding?.source === 'widget'
                          ? bound.history || []
                          : historyRef.current[el.id] || [];
                      if (el.accentColor === '#7c5cff' || (el.rowHeight === 'tall' && (el.colSpan || 1) === 1)) {
                        const trendPoints: TrendPoint[] =
                          chartHistory.length >= 2
                            ? chartHistory.slice(-10).map((pt) => ({
                                label: new Date(pt.t).toLocaleTimeString([], { minute: '2-digit', second: '2-digit' }),
                                value: Number(pt.v.toFixed(1)),
                              }))
                            : [
                                { label: 'Mon', value: 24 },
                                { label: 'Tue', value: 30 },
                                { label: 'Wed', value: 36 },
                                { label: 'Thu', value: 44 },
                                { label: 'Fri', value: 41 },
                                { label: 'Sat', value: 33 },
                                { label: 'Sun', value: 28 },
                              ];
                        return (
                          <div key={`e:${el.id}`} className={wrapperClass}>
                            <AreaTrendCard
                              title={el.title || 'Activity Over Time'}
                              points={trendPoints}
                              unit={unit}
                              accentColor={el.accentColor || '#7c5cff'}
                            />
                          </div>
                        );
                      }
                      const synthWidget: DashboardWidgetState = {
                        nodeId: el.id,
                        type: 'ui_chart',
                        label: el.title || 'Chart',
                        group: group.title,
                        tabId: '',
                        unit,
                        value: bound.value,
                        history: chartHistory,
                      };
                      const synthCfg: DashboardLayoutWidgetConfig = {
                        nodeId: el.id,
                        title: el.title,
                        rowHeight: el.rowHeight,
                        accentColor: el.accentColor,
                        order: el.order,
                      };
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <ChartCard widget={synthWidget} cfg={synthCfg} />
                        </div>
                      );
                    }

                    if (el.type === 'metric') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <div
                            className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between h-full ${rowHeightClass}`}
                          >
                            <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
                              {el.title || 'Metric'}
                            </span>
                            <div
                              className="text-2xl font-mono font-semibold text-[var(--wf-text)] tabular-nums mt-2"
                              style={el.accentColor ? { color: el.accentColor } : undefined}
                            >
                              {formatDisplayNumber(bound.value, decimals, unit)}
                            </div>
                            {el.binding?.key && el.binding.source !== 'none' && (
                              <span className="text-[10px] font-mono text-[var(--wf-text-subtle)] mt-1 truncate">
                                {el.binding.source}.{el.binding.key}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    }

                    if (el.type === 'progress') {
                      const min = el.props?.min ?? 0;
                      const max = el.props?.max ?? 100;
                      const num = Number(bound.value);
                      const valid = bound.value !== undefined && bound.value !== null && !Number.isNaN(num);
                      const pct = valid
                        ? Math.max(0, Math.min(100, ((num - min) / (max - min || 1)) * 100))
                        : 0;
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <div
                            className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${rowHeightClass}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
                                {el.title || 'Progress'}
                              </span>
                              <span className="text-xs font-mono font-semibold text-[var(--wf-text)] tabular-nums">
                                {valid ? `${num.toFixed(Math.max(0, decimals))}${unit}` : '—'}
                              </span>
                            </div>
                            <div className="w-full h-3 rounded-full bg-[var(--wf-border)] overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-200"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: el.accentColor || '#0d9488',
                                }}
                              />
                            </div>
                            <div className="flex justify-between text-[10px] font-mono text-[var(--wf-text-subtle)]">
                              <span>{min}{unit}</span>
                              <span>{Math.round(pct)}%</span>
                              <span>{max}{unit}</span>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    if (el.type === 'led') {
                      const isOn =
                        bound.value === true ||
                        bound.value === 1 ||
                        bound.value === '1' ||
                        String(bound.value).toLowerCase() === 'true' ||
                        String(bound.value).toLowerCase() === 'on';
                      const onColor = el.accentColor || '#1de982';
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <div
                            className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex items-center justify-between gap-4 h-full ${rowHeightClass}`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
                                {el.title || 'Status'}
                              </div>
                              <div className="text-xs font-mono font-semibold text-[var(--wf-text)] mt-1">
                                {isOn ? el.props?.onLabel || 'ON' : el.props?.offLabel || 'OFF'}
                              </div>
                            </div>
                            <span
                              className="w-5 h-5 rounded-full border border-white/20 shrink-0 transition-colors"
                              style={{
                                backgroundColor: isOn ? onColor : 'var(--wf-border-strong)',
                              }}
                            />
                          </div>
                        </div>
                      );
                    }

                    if (el.type === 'text') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <div
                            className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between h-full ${rowHeightClass}`}
                          >
                            <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
                              {el.title || 'Text'}
                            </span>
                            <p
                              className="text-sm font-medium text-[var(--wf-text)] mt-2 break-words"
                              style={el.accentColor ? { color: el.accentColor } : undefined}
                            >
                              {bound.value === null || bound.value === undefined
                                ? '—'
                                : typeof bound.value === 'object'
                                ? JSON.stringify(bound.value)
                                : String(bound.value)}
                            </p>
                          </div>
                        </div>
                      );
                    }

                    if (el.type === 'button') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <div
                            className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${rowHeightClass}`}
                          >
                            <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
                              {el.title || 'Action'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                dispatchElementAction(
                                  el,
                                  parseSubmittedValue(el.action?.payload ?? '1', 'text'),
                                )
                              }
                              className="h-10 px-4 rounded-md text-xs font-semibold text-white bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] active:scale-[0.98] transition-all"
                              style={el.accentColor ? { backgroundColor: el.accentColor } : undefined}
                            >
                              {el.props?.buttonLabel || el.title || 'Trigger'}
                            </button>
                          </div>
                        </div>
                      );
                    }

                    if (el.type === 'switch') {
                      const checked =
                        bound.value === true ||
                        bound.value === 1 ||
                        bound.value === '1' ||
                        String(bound.value).toLowerCase() === 'true';
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <div
                            className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex items-center justify-between gap-4 h-full ${rowHeightClass}`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
                                {el.title || 'Switch'}
                              </div>
                              <div className="text-xs font-mono text-[var(--wf-text-subtle)] mt-1">
                                {checked ? el.props?.onLabel || 'On' : el.props?.offLabel || 'Off'}
                              </div>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={checked}
                              onClick={() => dispatchElementAction(el, !checked)}
                              className={`w-12 h-7 rounded-full p-0.5 transition-colors ${
                                checked ? 'bg-[#0d9488]' : 'bg-[var(--wf-border-strong)]'
                              }`}
                              style={
                                checked && el.accentColor
                                  ? { backgroundColor: el.accentColor }
                                  : undefined
                              }
                            >
                              <span
                                className={`block w-6 h-6 rounded-full bg-white shadow-xs transition-transform ${
                                  checked ? 'translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>
                        </div>
                      );
                    }

                    if (el.type === 'slider') {
                      const min = el.props?.min ?? 0;
                      const max = el.props?.max ?? 100;
                      const step = el.props?.step ?? 1;
                      const num = Number(bound.value);
                      const currentVal = !Number.isNaN(num) && bound.value !== undefined ? num : min;
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <div
                            className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${rowHeightClass}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
                                {el.title || 'Slider'}
                              </span>
                              <span className="text-xs font-mono font-semibold text-[var(--wf-text)] tabular-nums">
                                {currentVal.toFixed(Math.max(0, decimals))}{unit}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={min}
                              max={max}
                              step={step}
                              value={Math.max(min, Math.min(max, currentVal))}
                              onChange={(e) => dispatchElementAction(el, Number(e.target.value))}
                              className="w-full cursor-pointer"
                              style={{ accentColor: el.accentColor || '#0d9488' }}
                            />
                            <div className="flex justify-between text-[10px] font-mono text-[var(--wf-text-subtle)]">
                              <span>{min}{unit}</span>
                              <span>{max}{unit}</span>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    if (el.type === 'template') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <TemplateCard
                            id={el.id}
                            title={el.title || 'HTML Template'}
                            html={el.props?.templateCode || ''}
                            value={bound.value}
                            height={el.props?.height}
                            badge="HTML"
                            accentColor={el.accentColor}
                            onSend={(payload) => dispatchElementAction(el, payload)}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'table') {
                      let tableData: unknown = bound.value;
                      if ((tableData === undefined || tableData === null) && el.props?.sampleDataText) {
                        try {
                          tableData = JSON.parse(el.props.sampleDataText);
                        } catch {
                          tableData = [];
                        }
                      }
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <TableWidgetCard
                            title={el.title || 'Data Table'}
                            data={tableData}
                            columns={parseDashboardColumns(el.props?.columnsText)}
                            pageSize={el.props?.pageSize || 10}
                            searchable={el.props?.searchable !== false}
                            showExport={el.props?.showExport !== false}
                            height={el.props?.height || 280}
                            accentColor={el.accentColor}
                            rowHeightClass={rowHeightClass}
                            onRowClick={(row) => dispatchElementAction(el, row)}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'form') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <FormWidgetCard
                            title={el.title || 'Form'}
                            fields={parseDashboardFormFields(el.props?.formFieldsText)}
                            value={bound.value}
                            submitLabel={el.props?.submitLabel || 'Submit'}
                            cancelLabel={el.props?.cancelLabel || 'Reset'}
                            accentColor={el.accentColor}
                            rowHeightClass={rowHeightClass}
                            onSubmit={(data) => dispatchElementAction(el, data)}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'dropdown') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <DropdownWidgetCard
                            title={el.title || 'Dropdown'}
                            options={parseDashboardOptions(el.props?.optionsText)}
                            value={bound.value}
                            placeholder={el.props?.placeholder || 'Choose option...'}
                            accentColor={el.accentColor}
                            rowHeightClass={rowHeightClass}
                            onChange={(val) => dispatchElementAction(el, val)}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'numeric') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <NumericWidgetCard
                            title={el.title || 'Numeric'}
                            value={bound.value}
                            min={el.props?.min ?? 0}
                            max={el.props?.max ?? 100}
                            step={el.props?.step ?? 1}
                            unit={unit}
                            accentColor={el.accentColor}
                            rowHeightClass={rowHeightClass}
                            onChange={(val) => dispatchElementAction(el, val)}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'buttongroup') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <ButtonGroupWidgetCard
                            title={el.title || 'Button Group'}
                            options={parseDashboardOptions(el.props?.optionsText)}
                            value={bound.value}
                            accentColor={el.accentColor}
                            rowHeightClass={rowHeightClass}
                            onChange={(val) => dispatchElementAction(el, val)}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'date') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <DatePickerWidgetCard
                            title={el.title || 'Date'}
                            value={bound.value}
                            rowHeightClass={rowHeightClass}
                            onChange={(val) => dispatchElementAction(el, val)}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'color') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <ColorPickerWidgetCard
                            title={el.title || 'Colour'}
                            value={bound.value}
                            rowHeightClass={rowHeightClass}
                            onChange={(val) => dispatchElementAction(el, val)}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'notification') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <NotificationWidgetCard
                            title={el.title || 'Notification'}
                            message={bound.value ?? el.props?.content ?? ''}
                            severity={el.props?.severity || 'info'}
                            rowHeightClass={rowHeightClass}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'kpi') {
                      const val = bound.value ?? el.props?.staticValue ?? '—';
                      const num = Number(val);
                      const display =
                        val === '—' || val === null || val === undefined || val === ''
                          ? '—'
                          : !Number.isNaN(num) && Number.isFinite(num) && el.props?.decimals !== undefined
                          ? num.toFixed(Math.max(0, el.props.decimals))
                          : String(val);
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <KpiStatCard
                            title={el.title || 'KPI'}
                            value={display}
                            unit={unit}
                            trend={el.props?.trend}
                            trendDir={el.props?.trendDir || 'up'}
                            subtitle={el.props?.subtitle}
                            accentColor={el.accentColor || '#3b82f6'}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'donut') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <DonutDistributionCard
                            title={el.title || 'Donut Chart'}
                            slices={parseJsonList<DonutSlice>(bound.value, el.props?.sampleDataText)}
                            centerCaption={el.props?.subtitle || 'Total'}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'map') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <WorldHotspotMapCard
                            title={el.title || 'World Event Map'}
                            hotspots={parseJsonList<MapHotspot>(bound.value, el.props?.sampleDataText)}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'alerts') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <RecentAlertsFeedCard
                            title={el.title || 'Recent Alerts'}
                            items={parseJsonList<AlertFeedItem>(bound.value, el.props?.sampleDataText)}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'ranked_bars') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <RankedBarListCard
                            title={el.title || 'Ranked Bars'}
                            items={parseJsonList<RankedBarItem>(bound.value, el.props?.sampleDataText)}
                          />
                        </div>
                      );
                    }

                    if (el.type === 'posture_ring') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <PostureRingCard
                            title={el.title || 'System Posture'}
                            score={Number(bound.value ?? el.props?.staticValue ?? 86) || 0}
                            statusLabel={el.props?.statusLabel}
                            description={el.props?.subtitle}
                            buttonLabel={el.props?.buttonLabel || 'View Details'}
                            accentColor={el.accentColor}
                            onAction={
                              el.action?.triggerNodeId || (el.action?.writeTarget && el.action.writeTarget !== 'none')
                                ? () => dispatchElementAction(el, Date.now())
                                : undefined
                            }
                          />
                        </div>
                      );
                    }

                    if (el.type === 'timeline') {
                      return (
                        <div key={`e:${el.id}`} className={wrapperClass}>
                          <EventsTimelineCard
                            title={el.title || 'Events Timeline'}
                            events={parseJsonList<TimelineEventItem>(bound.value, el.props?.sampleDataText)}
                          />
                        </div>
                      );
                    }

                    // Input box element
                    return (
                      <div key={`e:${el.id}`} className={wrapperClass}>
                        <InputElementCard
                          element={el}
                          value={bound.value}
                          rowHeightClass={rowHeightClass}
                          onSubmit={(val) => dispatchElementAction(el, val)}
                        />
                      </div>
                    );
                    })();

                    return (
                      <div
                        key={itemKey}
                        draggable={canDrag}
                        onDragStart={(e) => {
                          if (!canDrag) return;
                          const target = e.target as HTMLElement | null;
                          if (target?.closest('input,textarea,select,button,a,[role="switch"]')) {
                            e.preventDefault();
                            return;
                          }
                          setDragKey(itemKey);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', itemKey);
                        }}
                        onDragOver={(e) => {
                          if (!canDrag || !dragKey || dragKey === itemKey) return;
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect = 'move';
                          if (dropTarget?.groupId !== group.id || dropTarget?.itemKey !== itemKey) {
                            setDropTarget({ groupId: group.id, itemKey });
                          }
                        }}
                        onDrop={(e) => {
                          if (!canDrag || !dragKey) return;
                          e.preventDefault();
                          e.stopPropagation();
                          handleDropItem(group.id, itemKey);
                        }}
                        onDragEnd={() => {
                          setDragKey(null);
                          setDropTarget(null);
                        }}
                        className={`${COL_SPAN_CLASS[outerSpan]} group/drag relative rounded-lg transition-all ${
                          canDrag ? 'cursor-grab active:cursor-grabbing' : ''
                        } ${isDragging ? 'opacity-40' : ''} ${
                          isOverItem ? 'ring-2 ring-blue-500/80 ring-offset-2 ring-offset-[#000000]' : ''
                        }`}
                      >
                        {canDrag && (
                          <span
                            title="Drag to move"
                            className="pointer-events-none absolute top-2 right-2 z-10 w-5 h-5 rounded bg-black/55 border border-white/10 text-zinc-300 opacity-0 group-hover/drag:opacity-100 transition-opacity flex items-center justify-center"
                          >
                            <GripVertical className="w-3 h-3" />
                          </span>
                        )}
                        {cardNode}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
          </div>
        )}
      </div>
    </div>
  );

  if (layout.showSidebar && visibleGroups.length > 0) {
    return (
      <div className="flex-1 flex min-h-0 bg-[#000000] text-zinc-100">
        <aside
          className={`shrink-0 flex flex-col border-r border-[#18181b] bg-[#050506] transition-all duration-200 ${
            sidebarOpen ? 'w-[210px]' : 'w-[56px]'
          }`}
        >
          <div className="h-12 px-2.5 flex items-center justify-between border-b border-[#18181b]">
            {sidebarOpen && (
              <span className="text-[12.5px] font-semibold text-zinc-100 truncate px-1">
                {layout.title || 'Dashboard'}
              </span>
            )}
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              className="w-7 h-7 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/5 shrink-0"
            >
              {sidebarOpen ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          </div>
          <nav className="flex-1 p-2 space-y-1 overflow-y-auto wf-scroll">
            <button
              type="button"
              onClick={() => setActiveGroupId('all')}
              className={`w-full h-9 px-2.5 rounded-lg flex items-center gap-2.5 text-[12px] font-medium transition-colors ${
                activeGroupId === 'all'
                  ? 'bg-[#141418] text-zinc-100 border border-[#2a2a32]'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] border border-transparent'
              }`}
            >
              <LayoutGrid className="w-4 h-4 shrink-0" />
              {sidebarOpen && <span className="truncate">All Sections</span>}
            </button>
            {visibleGroups.map(({ group, items }) => {
              const active = activeGroupId === group.id;
              return (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => setActiveGroupId(group.id)}
                  className={`w-full h-9 px-2.5 rounded-lg flex items-center justify-between gap-2 text-[12px] font-medium transition-colors ${
                    active
                      ? 'bg-[#141418] text-zinc-100 border border-[#2a2a32]'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <span className="truncate">{sidebarOpen ? group.title : group.title.slice(0, 1).toUpperCase()}</span>
                  {sidebarOpen && (
                    <span className="text-[10px] font-mono text-zinc-500 tabular-nums">{items.length}</span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>
        {mainGrid}
      </div>
    );
  }

  return mainGrid;
}
