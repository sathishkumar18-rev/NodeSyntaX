import { Grid3X3, Link2, Maximize2, Minus, Play, Plus, Trash2, Unlink2 } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CableTie, DebugMessage, FlowNode, NodeDefinition, NodeStatus } from '../types/flow';
import {
  buildBundledWirePath,
  pruneCableTies,
  resolveCableTies,
  wireHitsRect,
  type Point2D,
  type ResolvedCableTie,
  type WireEndpointInfo,
} from '../utils/cableTies';
import {
  CARD_HEADER_H,
  CARD_NODE_WIDTH,
  CARD_PORT_ROW_H,
  CARD_WIDE_WIDTH,
  formatDebugCardPreview,
  getCardCodePreview,
  getCardInputLabel,
  getCardOutputLabels,
  getCardPreviewHeight,
  getHttpMethodColor,
  isCardPreviewNode,
} from '../utils/cardModeHelpers';
import { getInlineParams, getNodeStyle, getNodeSubtitle } from '../utils/nodeColors';
import { NodeIcon } from './NodeIcon';
import { CompactNodeBody, type NodeStyleName } from './CompactNodeBody';

interface WireRef {
  from: string;
  port: number;
  to: string;
}

export interface SubflowWireRef {
  kind: 'in' | 'out' | 'status';
  index: number;
  nodeId: string;
  port?: number;
}

interface NodeSyntaXCanvasProps {
  /** Latest value of each dashboard node, ready to display. */
  readings?: Record<string, string>;
  nodeStyle?: NodeStyleName;
  nodes: FlowNode[];
  groups?: FlowNode[];
  activeSubflow?: FlowNode;
  paletteMap: Map<string, NodeDefinition>;
  statuses: Record<string, NodeStatus>;
  selectedIds: string[];
  selectedWire: WireRef | null;
  cableTies?: CableTie[];
  onChangeCableTies?: (next: CableTie[], commit?: boolean) => void;
  onDeleteWires?: (wires: WireRef[]) => void;
  activePulses: Record<string, number>;
  nodePulses: Record<string, number>;
  runtimeRunning: boolean;
  editable: boolean;
  showInlineParams: boolean;
  onSelectNodes: (ids: string[]) => void;
  onSelectWire: (wire: WireRef | null) => void;
  onMoveNodes: (deltas: Array<{ id: string; x: number; y: number }>, commit: boolean) => void;
  onInlineParamChange: (nodeId: string, key: string, value: string) => void;
  onConnect: (fromId: string, port: number, toId: string) => void;
  onDropNewNode: (type: string, x: number, y: number) => void;
  onOpenEditor: (nodeId: string) => void;
  onInject: (nodeId: string) => void;
  onToggleDebug: (nodeId: string) => void;
  onSubflowConnectInput?: (targetNodeId: string) => void;
  onSubflowConnectOutput?: (outIndex: number, fromNodeId: string, port: number) => void;
  onSubflowConnectStatus?: (fromNodeId: string, port: number) => void;
  onSubflowRemoveWire?: (ref: SubflowWireRef) => void;
  onSubflowMovePort?: (kind: 'in' | 'out' | 'status', index: number, x: number, y: number) => void;
  onRenameGroup?: (groupId: string, name: string) => void;
  uiMode?: 'nodered' | 'card';
  debugByNode?: Record<string, DebugMessage>;
  onClearNodeDebug?: (nodeId: string) => void;
}

const NODE_WIDTH = 204;
const COMPACT_NODE_HEIGHT = 28;
/** Set by the canvas on each render, so the size helpers match the drawn style. */
let compactStyle: NodeStyleName = 'underline';


/** Display name of a node on the canvas. */
function getNodeLabel(node: FlowNode): string {
  const name = node.name && String(node.name).trim();
  return name || node.type.replace('ui_', '');
}

/** Compact nodes fit their label, in grid-friendly steps. */
function getCompactWidth(node: FlowNode, def: NodeDefinition | undefined): number {
  const width = 40 + getNodeLabel(node).length * 6.5;
  return Math.min(200, Math.max(100, Math.ceil(width / 20) * 20));
}
const COMPACT_PORT_STEP = 16;
const HEADER_HEIGHT = 26;
const SUBTITLE_HEIGHT = 22;
const PORT_ROW_HEIGHT = 22;
const PARAM_ROW_HEIGHT = 25;
const JUNCTION_SIZE = 18;
const GRID_STEP = 20;
const COMMENT_LINE_HEIGHT = 16;
const COMMENT_PAD_Y = 12;
const COMMENT_PAD_X = 16;
const COMMENT_MIN_W = 200;
const COMMENT_MAX_W = 520;

const STATUS_FILL_MAP: Record<string, string> = {
  green: '#1de982',
  red: '#ef4444',
  yellow: '#f59e0b',
  blue: '#3b82f6',
  purple: '#a78bfa',
  grey: '#6b7280',
};

function snap(v: number): number {
  return Math.round(v);
}

function getContrastTextForBg(bg: string): string | undefined {
  const clean = bg.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/.test(clean)) return undefined;
  const hex = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.48 ? '#111827' : '#f3f4f6';
}

function getCommentDisplayText(node: FlowNode): string {
  const info = String(node.info ?? '');
  if (info.length > 0) return info;
  if (node.name && String(node.name).trim() && String(node.name) !== 'Note') {
    return String(node.name);
  }
  return '';
}

function getNodeMetrics(
  node: FlowNode,
  def: NodeDefinition | undefined,
  showParams: boolean,
  uiMode: 'nodered' | 'card' = 'nodered',
  debugMsg?: DebugMessage,
) {
  if (node.type === 'junction') {
    return { w: JUNCTION_SIZE, h: JUNCTION_SIZE, inputs: 1, outputs: 1, portAreaTop: 0, portAreaH: JUNCTION_SIZE, params: [] };
  }
  if (node.type === 'comment') {
    const text = getCommentDisplayText(node);
    const rawLines = text.length > 0 ? text.split('\n') : ['Double-click to edit'];
    const longest = rawLines.reduce((max, l) => Math.max(max, l.length), 0);
    const w = Math.max(COMMENT_MIN_W, Math.min(COMMENT_MAX_W, Math.ceil(longest * 7.2 + COMMENT_PAD_X * 2 + 8)));
    const charsPerLine = Math.max(18, Math.floor((w - COMMENT_PAD_X * 2 - 4) / 7.0));
    let totalLines = 0;
    for (const line of rawLines) {
      totalLines += Math.max(1, Math.ceil(line.length / charsPerLine));
    }
    const h = Math.max(38, totalLines * COMMENT_LINE_HEIGHT + COMMENT_PAD_Y * 2);
    return { w, h, inputs: 0, outputs: 0, portAreaTop: 0, portAreaH: 0, params: [] };
  }

  const inputs = def ? def.inputs : 1;
  let outputs = def ? def.outputs : 1;
  if (def?.outputCountField) {
    if (node.type === 'switch' && Array.isArray(node.rules)) {
      outputs = Math.max(1, node.rules.length);
    } else {
      outputs = Math.max(0, Number(node[def.outputCountField] ?? outputs));
    }
  } else if (Array.isArray(node.wires)) {
    outputs = Math.max(outputs, node.wires.length);
  }

  const maxPorts = Math.max(inputs > 0 ? 1 : 0, outputs, 1);

  if (uiMode === 'card') {
    const w = isCardPreviewNode(node.type) ? CARD_WIDE_WIDTH : CARD_NODE_WIDTH;
    const portAreaTop = CARD_HEADER_H + 2;
    const portAreaH = maxPorts * CARD_PORT_ROW_H + 4;
    const previewH = getCardPreviewHeight(node, debugMsg);
    const params = showParams ? getInlineParams(node, def) : [];
    const paramsH = params.length > 0 ? params.length * PARAM_ROW_HEIGHT + 10 : 0;
    const h = portAreaTop + portAreaH + previewH + paramsH + 4;
    return { w, h, inputs, outputs, portAreaTop, portAreaH, params };
  }

  if (!showParams) {
    const h = maxPorts <= 1 ? COMPACT_NODE_HEIGHT : maxPorts * COMPACT_PORT_STEP + 10;
    const isHex = compactStyle === 'hex';
    const isFeature = compactStyle === 'feature';
    const height = isHex ? Math.max(36, h) : isFeature ? Math.max(40, h) : h;
    const portAreaTop = maxPorts <= 1 ? Math.round(height / 2) - 12 : Math.round((height - maxPorts * COMPACT_PORT_STEP) / 2);
    const width = isFeature
      ? Math.min(220, Math.max(140, Math.ceil((56 + getNodeLabel(node).length * 6.8) / 20) * 20))
      : getCompactWidth(node, def);
    return { w: isHex ? 40 : width, h: height, inputs, outputs, portAreaTop, portAreaH: height, params: [] };
  }
  const portAreaTop = HEADER_HEIGHT + SUBTITLE_HEIGHT;
  const portAreaH = maxPorts * PORT_ROW_HEIGHT + 4;
  const params = getInlineParams(node, def);
  const paramsH = params.length > 0 ? params.length * PARAM_ROW_HEIGHT + 12 : 0;
  const h = portAreaTop + portAreaH + paramsH;
  const w = NODE_WIDTH;

  return { w, h, inputs, outputs, portAreaTop, portAreaH, params };
}

function getInputPortPos(
  node: FlowNode,
  def: NodeDefinition | undefined,
  showParams: boolean,
  uiMode: 'nodered' | 'card' = 'nodered',
  debugMsg?: DebugMessage,
) {
  const m = getNodeMetrics(node, def, showParams, uiMode, debugMsg);
  const topY = (node.y || 0) - m.h / 2;
  if (uiMode === 'card') {
    return { x: (node.x || 0) - m.w / 2, y: topY + m.portAreaTop + 11 };
  }
  const yOffset = !showParams ? Math.round(m.h / 2) : m.portAreaTop + 12;
  return { x: (node.x || 0) - m.w / 2, y: topY + yOffset };
}

function getOutputPortPos(
  node: FlowNode,
  portIdx: number,
  def: NodeDefinition | undefined,
  showParams: boolean,
  uiMode: 'nodered' | 'card' = 'nodered',
  debugMsg?: DebugMessage,
) {
  const m = getNodeMetrics(node, def, showParams, uiMode, debugMsg);
  const topY = (node.y || 0) - m.h / 2;
  if (uiMode === 'card') {
    return { x: (node.x || 0) + m.w / 2, y: topY + m.portAreaTop + 11 + portIdx * CARD_PORT_ROW_H };
  }
  if (!showParams) {
    const yOffset =
      m.outputs <= 1
        ? Math.round(m.h / 2)
        : m.portAreaTop + Math.round(COMPACT_PORT_STEP / 2) + portIdx * COMPACT_PORT_STEP;
    return { x: (node.x || 0) + m.w / 2, y: topY + yOffset };
  }
  return { x: (node.x || 0) + m.w / 2, y: topY + m.portAreaTop + 12 + portIdx * PORT_ROW_HEIGHT };
}

function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.abs(x2 - x1);
  const c = Math.max(46, Math.min(180, dx * 0.55));
  if (x2 < x1) {
    const loop = Math.max(60, Math.min(140, Math.abs(y2 - y1) * 0.4 + 40));
    return `M ${x1} ${y1} C ${x1 + loop} ${y1}, ${x2 - loop} ${y2}, ${x2} ${y2}`;
  }
  return `M ${x1} ${y1} C ${x1 + c} ${y1}, ${x2 - c} ${y2}, ${x2} ${y2}`;
}

function bezierMidpoint(x1: number, y1: number, x2: number, y2: number): { x: number; y: number } {
  const dx = Math.abs(x2 - x1);
  const c = x2 < x1 ? Math.max(60, Math.min(140, Math.abs(y2 - y1) * 0.4 + 40)) : Math.max(46, Math.min(180, dx * 0.55));
  const cx1 = x1 + c;
  const cx2 = x2 - c;
  // Cubic bezier at t = 0.5: (p0 + 3*c1 + 3*c2 + p3) / 8
  return {
    x: (x1 + 3 * cx1 + 3 * cx2 + x2) / 8,
    y: (y1 + 3 * y1 + 3 * y2 + y2) / 8,
  };
}

export function NodeSyntaXCanvas({
  nodes,
  groups = [],
  activeSubflow,
  paletteMap,
  statuses,
  readings = {},
  nodeStyle = 'underline',
  selectedIds,
  selectedWire,
  cableTies = [],
  onChangeCableTies,
  onDeleteWires,
  activePulses,
  nodePulses,
  runtimeRunning,
  editable,
  showInlineParams,
  onSelectNodes,
  onSelectWire,
  onMoveNodes,
  onInlineParamChange,
  onConnect,
  onDropNewNode,
  onOpenEditor,
  onInject,
  onToggleDebug,
  onSubflowConnectInput,
  onSubflowConnectOutput,
  onSubflowConnectStatus,
  onSubflowRemoveWire,
  onSubflowMovePort,
  onRenameGroup,
  uiMode = 'nodered',
  debugByNode = {},
  onClearNodeDebug,
}: NodeSyntaXCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState({ x: 40, y: 20 });
  const [zoom, setZoom] = useState(1);
  const [gridMode, setGridMode] = useState<'lines' | 'dots' | 'empty'>('lines');
  const [hoveredWire, setHoveredWire] = useState<string | null>(null);
  const [hoveredTieId, setHoveredTieId] = useState<string | null>(null);
  const [selectedWireKeys, setSelectedWireKeys] = useState<string[]>([]);
  const selectedWireKeysRef = useRef<string[]>([]);
  useEffect(() => {
    selectedWireKeysRef.current = selectedWireKeys;
  }, [selectedWireKeys]);
  const [draggingTie, setDraggingTie] = useState<{
    id: string;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const [wireMenu, setWireMenu] = useState<{
    kind: 'wire' | 'tie';
    screenX: number;
    screenY: number;
    worldX: number;
    worldY: number;
    wireKey?: string;
    tieId?: string;
  } | null>(null);

  const [draggingNodes, setDraggingNodes] = useState<{
    startX: number;
    startY: number;
    origins: Array<{ id: string; x: number; y: number }>;
    moved: boolean;
  } | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    dx: number;
    dy: number;
    ids: Set<string>;
  } | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const dragMovedRef = useRef(false);
  const dragDeltaRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  const [panning, setPanning] = useState<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const [drawingWire, setDrawingWire] = useState<{
    fromId: string;
    port: number;
    direction?: 'from-output' | 'from-input';
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);

  const [lasso, setLasso] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    additive: boolean;
    baseSelection: string[];
  } | null>(null);

  const [draggingSfPort, setDraggingSfPort] = useState<{
    kind: 'in' | 'out' | 'status';
    index: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const lastBgClickRef = useRef<{ ts: number; x: number; y: number } | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupNameDraft, setGroupNameDraft] = useState('');
  const commentBackupRef = useRef<string>('');
  const commentInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!editable && editingCommentId) {
      setEditingCommentId(null);
    }
  }, [editable, editingCommentId]);

  useEffect(() => {
    if (editingCommentId && commentInputRef.current) {
      const el = commentInputRef.current;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }
  }, [editingCommentId]);

  compactStyle = nodeStyle;

  const nodeMap = useMemo(() => {
    const m = new Map<string, FlowNode>();
    for (const n of nodes) m.set(n.id, n);
    return m;
  }, [nodes]);

  // Apply live local drag offset so wires & groups stay locked to dragged nodes without re-rendering App
  const renderNodes = useMemo(() => {
    if (!dragPreview || (dragPreview.dx === 0 && dragPreview.dy === 0)) return nodes;
    const { dx, dy, ids } = dragPreview;
    return nodes.map((n) =>
      ids.has(n.id) ? { ...n, x: (n.x || 0) + dx, y: (n.y || 0) + dy } : n,
    );
  }, [nodes, dragPreview]);

  const renderNodeMap = useMemo(() => {
    if (renderNodes === nodes) return nodeMap;
    const m = new Map<string, FlowNode>();
    for (const n of renderNodes) m.set(n.id, n);
    return m;
  }, [renderNodes, nodes, nodeMap]);

  const toCanvasCoords = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom],
  );

  // Build raw wire endpoints, resolve cable ties, and compute smooth parallel bundled Bezier paths
  const { wires, resolvedTies, wireEndpointsMap } = useMemo(() => {
    const raw: Array<WireRef & WireEndpointInfo> = [];
    const epMap = new Map<string, WireEndpointInfo>();

    for (const src of renderNodes) {
      if (!Array.isArray(src.wires)) continue;
      const srcDef = paletteMap.get(src.type);
      src.wires.forEach((targets, port) => {
        if (!Array.isArray(targets)) return;
        const p1 = getOutputPortPos(src, port, srcDef, showInlineParams, uiMode, debugByNode[src.id]);
        for (const targetId of targets) {
          const dst = renderNodeMap.get(targetId);
          if (!dst) continue;
          const dstDef = paletteMap.get(dst.type);
          const p2 = getInputPortPos(dst, dstDef, showInlineParams, uiMode, debugByNode[dst.id]);
          const key = `${src.id}:${port}:${targetId}`;
          const info: WireEndpointInfo = { key, p1, p2 };
          epMap.set(key, info);
          raw.push({ from: src.id, port, to: targetId, ...info });
        }
      });
    }

    const rTies = resolveCableTies(cableTies, epMap);
    const tiesByWire = new Map<string, ResolvedCableTie[]>();
    for (const rt of rTies) {
      for (const wk of rt.liveWires) {
        if (!tiesByWire.has(wk)) tiesByWire.set(wk, []);
        tiesByWire.get(wk)!.push(rt);
      }
    }

    const list: Array<
      WireRef & {
        key: string;
        path: string;
        midX: number;
        midY: number;
        p1: Point2D;
        p2: Point2D;
        ties: ResolvedCableTie[];
        tied: boolean;
      }
    > = raw.map((w) => {
      const tiesForWire = tiesByWire.get(w.key) || [];
      const built = buildBundledWirePath(w, tiesForWire, bezierPath);
      return {
        from: w.from,
        port: w.port,
        to: w.to,
        key: w.key,
        path: built.path,
        midX: built.mid.x,
        midY: built.mid.y,
        p1: w.p1,
        p2: w.p2,
        ties: tiesForWire,
        tied: tiesForWire.length > 0,
      };
    });

    return { wires: list, resolvedTies: rTies, wireEndpointsMap: epMap };
  }, [nodeStyle, renderNodes, renderNodeMap, paletteMap, showInlineParams, uiMode, debugByNode, cableTies]);

  // Keep selectedWireKeys clean if wires disappear
  useEffect(() => {
    setSelectedWireKeys((prev) => {
      if (prev.length === 0) return prev;
      const filtered = prev.filter((k) => wireEndpointsMap.has(k));
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [wireEndpointsMap]);

  // Sync single selectedWire prop -> multi-select array when cleared externally
  useEffect(() => {
    if (!selectedWire && selectedWireKeys.length === 1) {
      // Keep multi-selection untouched when user intentionally selected 2+ wires
      const k = selectedWireKeys[0];
      if (!wireEndpointsMap.has(k)) setSelectedWireKeys([]);
    }
  }, [selectedWire, selectedWireKeys, wireEndpointsMap]);

  const handleTieSelectedWires = useCallback(
    (wireKeys: string[], x: number, y: number) => {
      if (!onChangeCableTies || !editable) return;
      const valid = Array.from(new Set(wireKeys.filter((k) => wireEndpointsMap.has(k))));
      if (valid.length < 2) return;
      const newTie: CableTie = {
        id: `tie_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        x: Math.round(x),
        y: Math.round(y),
        wires: valid,
      };
      onChangeCableTies([...cableTies, newTie], true);
      setSelectedWireKeys([]);
      onSelectWire(null);
      setWireMenu(null);
    },
    [cableTies, editable, onChangeCableTies, onSelectWire, wireEndpointsMap],
  );

  const handleUntieWires = useCallback(
    (wireKeys: string[]) => {
      if (!onChangeCableTies || wireKeys.length === 0) return;
      const dropSet = new Set(wireKeys);
      const next = cableTies
        .map((t) => ({ ...t, wires: t.wires.filter((k) => !dropSet.has(k)) }))
        .filter((t) => t.wires.length >= 2);
      onChangeCableTies(next, true);
      setWireMenu(null);
    },
    [cableTies, onChangeCableTies],
  );

  const handleRemoveTie = useCallback(
    (tieId: string) => {
      if (!onChangeCableTies) return;
      onChangeCableTies(
        cableTies.filter((t) => t.id !== tieId),
        true,
      );
      setWireMenu(null);
    },
    [cableTies, onChangeCableTies],
  );

  const handleUntieBundle = useCallback(
    (tieId: string) => {
      const target = cableTies.find((t) => t.id === tieId);
      if (!target) return;
      handleUntieWires(target.wires);
    },
    [cableTies, handleUntieWires],
  );

  // Close wire context menu on outside click or Escape
  useEffect(() => {
    if (!wireMenu) return;
    const onDown = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest('[data-wire-context-menu="true"]')) return;
      setWireMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWireMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [wireMenu]);

  // Allow Delete / Backspace to delete multi-selected wires cleanly
  useEffect(() => {
    if (!editable || selectedWireKeys.length === 0 || !onDeleteWires) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) {
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const refs = selectedWireKeys
          .map((k) => wires.find((w) => w.key === k))
          .filter((w): w is NonNullable<typeof w> => Boolean(w))
          .map((w) => ({ from: w.from, port: w.port, to: w.to }));
        if (refs.length > 0) {
          e.preventDefault();
          onDeleteWires(refs);
          setSelectedWireKeys([]);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editable, selectedWireKeys, onDeleteWires, wires]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (draggingTie && onChangeCableTies) {
        const cur = toCanvasCoords(e.clientX, e.clientY);
        const dx = cur.x - draggingTie.startX;
        const dy = cur.y - draggingTie.startY;
        const moved = draggingTie.moved || Math.abs(dx) > 2 || Math.abs(dy) > 2;
        if (moved) {
          if (!draggingTie.moved) {
            setDraggingTie((prev) => (prev ? { ...prev, moved: true } : null));
          }
          onChangeCableTies(
            cableTies.map((t) =>
              t.id === draggingTie.id
                ? { ...t, x: Math.round(draggingTie.originX + dx), y: Math.round(draggingTie.originY + dy) }
                : t,
            ),
            false,
          );
        }
        return;
      }
      if (panning) {
        setPan({
          x: panning.originX + (e.clientX - panning.startX),
          y: panning.originY + (e.clientY - panning.startY),
        });
        return;
      }
      if (draggingNodes) {
        const cur = toCanvasCoords(e.clientX, e.clientY);
        const dx = cur.x - draggingNodes.startX;
        const dy = cur.y - draggingNodes.startY;
        const moved = dragMovedRef.current || Math.abs(dx) > 2 || Math.abs(dy) > 2;
        if (moved) {
          dragMovedRef.current = true;
          dragDeltaRef.current = { dx: snap(dx), dy: snap(dy) };
          if (dragRafRef.current === null) {
            const ids = new Set(draggingNodes.origins.map((o) => o.id));
            dragRafRef.current = requestAnimationFrame(() => {
              dragRafRef.current = null;
              setDragPreview({
                dx: dragDeltaRef.current.dx,
                dy: dragDeltaRef.current.dy,
                ids,
              });
            });
          }
        }
        return;
      }
      if (drawingWire) {
        const cur = toCanvasCoords(e.clientX, e.clientY);
        setDrawingWire((prev) => (prev ? { ...prev, curX: cur.x, curY: cur.y } : null));
        return;
      }
      if (lasso) {
        const cur = toCanvasCoords(e.clientX, e.clientY);
        setLasso((prev) => (prev ? { ...prev, curX: cur.x, curY: cur.y } : null));
        return;
      }
      if (draggingSfPort && onSubflowMovePort) {
        const dx = (e.clientX - draggingSfPort.startX) / zoom;
        const dy = (e.clientY - draggingSfPort.startY) / zoom;
        onSubflowMovePort(
          draggingSfPort.kind,
          draggingSfPort.index,
          snap(draggingSfPort.originX + dx),
          snap(draggingSfPort.originY + dy),
        );
      }
    };

    const getLassoHits = (box: { startX: number; startY: number; curX: number; curY: number }) => {
      const minX = Math.min(box.startX, box.curX);
      const maxX = Math.max(box.startX, box.curX);
      const minY = Math.min(box.startY, box.curY);
      const maxY = Math.max(box.startY, box.curY);
      return nodes
        .filter((n) => {
          const m = getNodeMetrics(n, paletteMap.get(n.type), showInlineParams, uiMode, debugByNode[n.id]);
          const left = (n.x || 0) - m.w / 2;
          const right = left + m.w;
          const top = (n.y || 0) - m.h / 2;
          const bottom = top + m.h;
          return right >= minX && left <= maxX && bottom >= minY && top <= maxY;
        })
        .map((n) => n.id);
    };

    const onUp = () => {
      if (panning) setPanning(null);
      if (draggingNodes) {
        if (dragRafRef.current !== null) {
          cancelAnimationFrame(dragRafRef.current);
          dragRafRef.current = null;
        }
        if (dragMovedRef.current) {
          const { dx, dy } = dragDeltaRef.current;
          const updates = draggingNodes.origins.map((o) => ({
            id: o.id,
            x: snap(o.x + dx),
            y: snap(o.y + dy),
          }));
          onMoveNodes(updates, true);
        }
        dragMovedRef.current = false;
        dragDeltaRef.current = { dx: 0, dy: 0 };
        setDragPreview(null);
        setDraggingNodes(null);
      }
      if (draggingTie) {
        if (draggingTie.moved && onChangeCableTies) {
          const validKeys = new Set(wireEndpointsMap.keys());
          onChangeCableTies(pruneCableTies(cableTies, validKeys), true);
        }
        setDraggingTie(null);
      }
      if (drawingWire) setDrawingWire(null);
      if (draggingSfPort) setDraggingSfPort(null);
      if (lasso) {
        const dx = Math.abs(lasso.curX - lasso.startX);
        const dy = Math.abs(lasso.curY - lasso.startY);
        if (dx > 5 || dy > 5) {
          lastBgClickRef.current = null;
          const hit = getLassoHits(lasso);
          if (hit.length > 0) {
            if (lasso.additive) {
              const merged = new Set([...lasso.baseSelection, ...hit]);
              onSelectNodes(Array.from(merged));
            } else {
              onSelectNodes(hit);
              setSelectedWireKeys([]);
              onSelectWire(null);
            }
          } else {
            // No nodes enclosed -> select all wires crossed by the lasso box for easy bundling!
            const rect = {
              x1: Math.min(lasso.startX, lasso.curX),
              y1: Math.min(lasso.startY, lasso.curY),
              x2: Math.max(lasso.startX, lasso.curX),
              y2: Math.max(lasso.startY, lasso.curY),
            };
            const hitWires = wires
              .filter((w) => wireHitsRect(w.p1, w.p2, w.ties, rect))
              .map((w) => w.key);
            if (hitWires.length > 0) {
              onSelectNodes([]);
              setSelectedWireKeys((prev) =>
                lasso.additive ? Array.from(new Set([...prev, ...hitWires])) : hitWires,
              );
              const first = wires.find((w) => w.key === hitWires[0]);
              onSelectWire(first ? { from: first.from, port: first.port, to: first.to } : null);
            } else if (!lasso.additive) {
              onSelectNodes([]);
              setSelectedWireKeys([]);
              onSelectWire(null);
            }
          }
        } else if (!lasso.additive) {
          onSelectNodes([]);
          setSelectedWireKeys([]);
          onSelectWire(null);
        }
        setLasso(null);
      }
    };

    const onCancel = () => {
      if (dragRafRef.current !== null) {
        cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = null;
      }
      dragMovedRef.current = false;
      dragDeltaRef.current = { dx: 0, dy: 0 };
      setDragPreview(null);
      setPanning(null);
      setDraggingNodes(null);
      setDraggingTie(null);
      setDrawingWire(null);
      setDraggingSfPort(null);
      setLasso(null);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (drawingWire || draggingNodes || draggingTie || panning || draggingSfPort || lasso)) {
        onCancel();
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', onCancel);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', onCancel);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    panning,
    draggingNodes,
    draggingTie,
    draggingSfPort,
    drawingWire,
    lasso,
    nodes,
    wires,
    cableTies,
    wireEndpointsMap,
    paletteMap,
    showInlineParams,
    uiMode,
    debugByNode,
    zoom,
    onMoveNodes,
    onChangeCableTies,
    onSelectNodes,
    onSelectWire,
    onSubflowMovePort,
    toCanvasCoords,
  ]);

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const delta = e.deltaY < 0 ? 1.09 : 0.92;
      const nextZoom = Math.max(0.4, Math.min(2, zoom * delta));
      const ratio = nextZoom / zoom;
      setPan({
        x: mouseX - (mouseX - pan.x) * ratio,
        y: mouseY - (mouseY - pan.y) * ratio,
      });
      setZoom(nextZoom);
    } else {
      setPan((prev) => ({ x: prev.x - e.deltaX, y: prev.y - e.deltaY }));
    }
  };

  const handleFitView = () => {
    if (nodes.length === 0 || !containerRef.current) {
      setPan({ x: 40, y: 20 });
      setZoom(1);
      return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      const m = getNodeMetrics(n, paletteMap.get(n.type), showInlineParams, uiMode, debugByNode[n.id]);
      minX = Math.min(minX, (n.x || 0) - m.w / 2);
      minY = Math.min(minY, (n.y || 0) - m.h / 2);
      maxX = Math.max(maxX, (n.x || 0) + m.w / 2);
      maxY = Math.max(maxY, (n.y || 0) + m.h / 2);
    }
    const contentW = Math.max(200, maxX - minX + 120);
    const contentH = Math.max(200, maxY - minY + 120);
    const nextZoom = Math.max(0.45, Math.min(1.05, Math.min(rect.width / contentW, rect.height / contentH)));
    setZoom(nextZoom);
    setPan({
      x: (rect.width - (maxX + minX) * nextZoom) / 2,
      y: (rect.height - (maxY + minY) * nextZoom) / 2,
    });
  };

  useEffect(() => {
    const onZoomCmd = (e: Event) => {
      const action = (e as CustomEvent<string>).detail;
      if (action === 'in') {
        setZoom((z) => Math.min(2, Number((z + 0.1).toFixed(2))));
      } else if (action === 'out') {
        setZoom((z) => Math.max(0.4, Number((z - 0.1).toFixed(2))));
      } else if (action === 'reset') {
        handleFitView();
      } else if (action === 'grid-lines') {
        setGridMode('lines');
      } else if (action === 'grid-dots') {
        setGridMode('dots');
      } else if (action === 'grid-empty') {
        setGridMode('empty');
      }
    };
    window.addEventListener('nodesyntax:zoom', onZoomCmd);
    return () => window.removeEventListener('nodesyntax:zoom', onZoomCmd);
  });

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.canvasBg) return;
    if (e.button !== 0) return;

    const now = Date.now();
    const last = lastBgClickRef.current;
    const isDoubleTap =
      last !== null &&
      now - last.ts < 340 &&
      Math.hypot(e.clientX - last.x, e.clientY - last.y) < 16;

    if (isDoubleTap) {
      // Only double-tap left mouse button pans the editor pane
      lastBgClickRef.current = null;
      setLasso(null);
      setPanning({ startX: e.clientX, startY: e.clientY, originX: pan.x, originY: pan.y });
      return;
    }

    lastBgClickRef.current = { ts: now, x: e.clientX, y: e.clientY };
    const pt = toCanvasCoords(e.clientX, e.clientY);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    setLasso({
      startX: pt.x,
      startY: pt.y,
      curX: pt.x,
      curY: pt.y,
      additive,
      baseSelection: additive ? selectedIds : [],
    });
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!editable) return;
    if (e.dataTransfer.types.includes('application/nodesyntax-node')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!editable) return;
    const type = e.dataTransfer.getData('application/nodesyntax-node');
    if (!type) return;
    e.preventDefault();
    const pt = toCanvasCoords(e.clientX, e.clientY);
    onDropNewNode(type, snap(pt.x), snap(pt.y));
  };

  const bgSize =
    gridMode === 'lines'
      ? `${GRID_STEP * zoom}px ${GRID_STEP * zoom}px`
      : gridMode === 'dots'
      ? `${GRID_STEP * zoom}px ${GRID_STEP * zoom}px`
      : undefined;
  const bgPos = `${pan.x}px ${pan.y}px`;

  return (
    <div
      ref={containerRef}
      data-canvas-bg="true"
      onMouseDown={handleCanvasMouseDown}
      onWheel={handleWheel}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className={`relative flex-1 overflow-hidden select-none ${
        gridMode === 'lines'
          ? 'wf-canvas-grid'
          : gridMode === 'dots'
          ? 'wf-canvas-dots'
          : 'wf-canvas-empty'
      } ${panning ? 'cursor-grabbing' : 'cursor-default'}`}
      style={{
        backgroundSize: bgSize,
        backgroundPosition: bgPos,
      }}
    >
      {/* Transformed world layer */}
      <div
        data-canvas-bg="true"
        className="absolute inset-0 origin-top-left"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        }}
      >
        {/* Group Outline Rectangles Layer (behind wires & nodes) */}
        {groups.map((grp) => {
          const memberIds = Array.isArray(grp.nodes) ? (grp.nodes as string[]) : [];
          const memberNodes = renderNodes.filter(
            (n) => n.g === grp.id || memberIds.includes(n.id),
          );
          let left = Number(grp.x ?? 100);
          let top = Number(grp.y ?? 100);
          let width = Number(grp.w ?? 260);
          let height = Number(grp.h ?? 140);
          if (memberNodes.length > 0) {
            let minX = Infinity;
            let minY = Infinity;
            let maxX = -Infinity;
            let maxY = -Infinity;
            for (const mn of memberNodes) {
              const mm = getNodeMetrics(mn, paletteMap.get(mn.type), showInlineParams, uiMode, debugByNode[mn.id]);
              minX = Math.min(minX, (mn.x || 0) - mm.w / 2);
              minY = Math.min(minY, (mn.y || 0) - mm.h / 2);
              maxX = Math.max(maxX, (mn.x || 0) + mm.w / 2);
              maxY = Math.max(maxY, (mn.y || 0) + mm.h / 2);
            }
            left = minX - 24;
            top = minY - 34;
            width = maxX - minX + 48;
            height = maxY - minY + 56;
          }
          const hasSelectedMember = memberNodes.some((mn) => selectedIds.includes(mn.id));
          return (
            <div
              key={grp.id}
              data-group-id={grp.id}
              style={{ left, top, width, height }}
              className={`absolute rounded-[5px] border-2 pointer-events-none transition-shadow ${
                hasSelectedMember
                  ? 'border-[var(--wf-terminal)] bg-[var(--wf-terminal)]/[0.06] shadow-[0_0_12px_var(--wf-terminal-glow)]'
                  : 'border-[var(--wf-terminal)]/75 bg-[var(--wf-terminal)]/[0.03]'
              }`}
            >
              {editingGroupId === grp.id ? (
                <input
                  type="text"
                  autoFocus
                  value={groupNameDraft}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setGroupNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      if (groupNameDraft.trim()) onRenameGroup?.(grp.id, groupNameDraft.trim());
                      setEditingGroupId(null);
                    } else if (e.key === 'Escape') {
                      setEditingGroupId(null);
                    }
                  }}
                  onBlur={() => {
                    if (groupNameDraft.trim()) onRenameGroup?.(grp.id, groupNameDraft.trim());
                    setEditingGroupId(null);
                  }}
                  placeholder="Group name"
                  className="pointer-events-auto absolute -top-[1px] -left-[1px] px-2 h-[20px] min-w-[96px] rounded-tl-[3px] rounded-br-[4px] bg-[var(--wf-terminal)] text-black text-[10px] font-bold tracking-[0.03em] focus:outline-none focus:ring-2 focus:ring-white"
                />
              ) : (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    const ids = memberNodes.map((mn) => mn.id);
                    if (ids.length > 0) onSelectNodes(ids);
                    if (editable && ids.length > 0) {
                      const pt = toCanvasCoords(e.clientX, e.clientY);
                      dragMovedRef.current = false;
                      dragDeltaRef.current = { dx: 0, dy: 0 };
                      setDraggingNodes({
                        startX: pt.x,
                        startY: pt.y,
                        origins: memberNodes.map((mn) => ({
                          id: mn.id,
                          x: mn.x || 0,
                          y: mn.y || 0,
                        })),
                        moved: false,
                      });
                    }
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (!editable) return;
                    setGroupNameDraft(String(grp.name || 'Group'));
                    setEditingGroupId(grp.id);
                  }}
                  className="pointer-events-auto absolute -top-[1px] -left-[1px] px-2 h-[20px] rounded-tl-[3px] rounded-br-[4px] bg-[var(--wf-terminal)] text-black text-[10px] font-bold tracking-[0.03em] flex items-center gap-1 cursor-move hover:brightness-105"
                  title="Drag to move group · Double-click to rename"
                >
                  <span>{String(grp.name || 'Group')}</span>
                </button>
              )}
            </div>
          );
        })}

        {/* Glowing SVG Bezier Wires */}
        <svg className="absolute overflow-visible pointer-events-none" style={{ left: 0, top: 0, width: 1, height: 1 }}>
          {/* Subflow virtual port wires */}
          {activeSubflow &&
            (activeSubflow.in || []).map((inPort, idx) =>
              (inPort.wires || []).map((w, wi) => {
                const dst = nodeMap.get(w.id);
                if (!dst) return null;
                const dstPos = getInputPortPos(dst, paletteMap.get(dst.type), showInlineParams, uiMode, debugByNode[dst.id]);
                const d = bezierPath(inPort.x + 36, inPort.y, dstPos.x, dstPos.y);
                return (
                  <g key={`sf-in-${idx}-${w.id}-${wi}`} className="pointer-events-auto">
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSubflowRemoveWire?.({ kind: 'in', index: idx, nodeId: w.id });
                      }}
                    >
                      <title>Click to remove subflow input wire</title>
                    </path>
                    <path
                      d={d}
                      fill="none"
                      stroke="#DDAA99"
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      className="pointer-events-none"
                    />
                  </g>
                );
              }),
            )}

          {activeSubflow &&
            (activeSubflow.out || []).map((outPort, idx) =>
              (outPort.wires || []).map((w, wi) => {
                const src = nodeMap.get(w.id);
                if (!src) return null;
                const srcPos = getOutputPortPos(src, w.port ?? 0, paletteMap.get(src.type), showInlineParams, uiMode, debugByNode[src.id]);
                const d = bezierPath(srcPos.x, srcPos.y, outPort.x - 36, outPort.y);
                return (
                  <g key={`sf-out-${idx}-${w.id}-${w.port ?? 0}-${wi}`} className="pointer-events-auto">
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSubflowRemoveWire?.({ kind: 'out', index: idx, nodeId: w.id, port: w.port ?? 0 });
                      }}
                    >
                      <title>Click to remove subflow output wire</title>
                    </path>
                    <path
                      d={d}
                      fill="none"
                      stroke="#DDAA99"
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      className="pointer-events-none"
                    />
                  </g>
                );
              }),
            )}

          {activeSubflow?.status &&
            (activeSubflow.status.wires || []).map((w, wi) => {
              const src = nodeMap.get(w.id);
              if (!src) return null;
              const srcPos = getOutputPortPos(src, w.port ?? 0, paletteMap.get(src.type), showInlineParams, uiMode, debugByNode[src.id]);
              const d = bezierPath(srcPos.x, srcPos.y, activeSubflow.status!.x - 36, activeSubflow.status!.y);
              return (
                <g key={`sf-status-${w.id}-${w.port ?? 0}-${wi}`} className="pointer-events-auto">
                  <path
                    d={d}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSubflowRemoveWire?.({ kind: 'status', index: 0, nodeId: w.id, port: w.port ?? 0 });
                    }}
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth={2.2}
                    strokeDasharray="4 3"
                    strokeLinecap="round"
                    className="pointer-events-none"
                  />
                </g>
              );
            })}

          {wires.map((w) => {
            const isSingleSelected =
              selectedWire?.from === w.from &&
              selectedWire?.port === w.port &&
              selectedWire?.to === w.to;
            const isSelected = isSingleSelected || selectedWireKeys.includes(w.key);
            const isInHoveredTie = Boolean(
              hoveredTieId && w.ties.some((rt) => rt.tie.id === hoveredTieId),
            );
            const isHovered = hoveredWire === w.key || isInHoveredTie;
            const targetStatus = statuses[w.to];
            const isTargetError = targetStatus?.fill === 'red';
            const pulseTs = activePulses[`${w.from}:${w.to}`];
            const isPulsing = Boolean(runtimeRunning && !isTargetError && pulseTs && Date.now() - pulseTs < 650);
            const wireClass = isTargetError
              ? 'pointer-events-none wf-wire-error'
              : !runtimeRunning
              ? 'pointer-events-none transition-colors'
              : isPulsing
              ? 'pointer-events-none transition-colors wf-wire-pulse'
              : 'pointer-events-none transition-colors wf-wire-running';

            return (
              <g key={w.key} className="pointer-events-auto">
                {isTargetError && (
                  <title>{targetStatus?.text || 'Connection or parameter error on target node'}</title>
                )}
                <path
                  d={w.path}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredWire(w.key)}
                  onMouseLeave={() => setHoveredWire(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setWireMenu(null);
                    onSelectNodes([]);
                    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
                    if (additive) {
                      const prev = selectedWireKeysRef.current;
                      const base =
                        prev.length > 0
                          ? prev
                          : selectedWire
                          ? [`${selectedWire.from}:${selectedWire.port}:${selectedWire.to}`]
                          : [];
                      const next = base.includes(w.key)
                        ? base.filter((k) => k !== w.key)
                        : [...base, w.key];
                      selectedWireKeysRef.current = next;
                      setSelectedWireKeys(next);
                      if (next.length === 0) onSelectWire(null);
                      else {
                        const first = wires.find((item) => item.key === next[0]);
                        onSelectWire(
                          first ? { from: first.from, port: first.port, to: first.to } : null,
                        );
                      }
                    } else {
                      selectedWireKeysRef.current = [w.key];
                      setSelectedWireKeys([w.key]);
                      onSelectWire({ from: w.from, port: w.port, to: w.to });
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const rect = containerRef.current?.getBoundingClientRect();
                    const worldPt = toCanvasCoords(e.clientX, e.clientY);
                    if (!selectedWireKeys.includes(w.key)) {
                      setSelectedWireKeys([w.key]);
                      onSelectNodes([]);
                      onSelectWire({ from: w.from, port: w.port, to: w.to });
                    }
                    setWireMenu({
                      kind: 'wire',
                      screenX: rect ? e.clientX - rect.left : e.clientX,
                      screenY: rect ? e.clientY - rect.top : e.clientY,
                      worldX: worldPt.x,
                      worldY: worldPt.y,
                      wireKey: w.key,
                    });
                  }}
                />
                <path
                  d={w.path}
                  fill="none"
                  stroke={
                    isSelected
                      ? 'var(--wf-wire-selected)'
                      : isTargetError
                      ? '#ef4444'
                      : isPulsing
                      ? 'var(--wf-wire-active)'
                      : isInHoveredTie
                      ? 'var(--wf-terminal)'
                      : 'var(--wf-wire)'
                  }
                  strokeWidth={
                    isSelected || isHovered || isPulsing || isTargetError
                      ? 3
                      : w.tied
                      ? 2.1
                      : 2.3
                  }
                  strokeLinecap="round"
                  opacity={runtimeRunning || isSelected || isHovered || isTargetError ? 1 : 0.7}
                  className={wireClass}
                />
                {isTargetError && (
                  <g transform={`translate(${w.midX}, ${w.midY})`} className="pointer-events-none">
                    <circle r={7} fill="#160606" stroke="#ef4444" strokeWidth={1.6} />
                    <line x1={-3} y1={-3} x2={3} y2={3} stroke="#ef4444" strokeWidth={1.6} strokeLinecap="round" />
                    <line x1={3} y1={-3} x2={-3} y2={3} stroke="#ef4444" strokeWidth={1.6} strokeLinecap="round" />
                  </g>
                )}
              </g>
            );
          })}

          {/* Metallic Zip-Tie Collars on Bundled Wires */}
          {resolvedTies.map((rt) => {
            const halfW = rt.collarWidth / 2;
            const isHovered = hoveredTieId === rt.tie.id;
            const isDragging = draggingTie?.id === rt.tie.id;
            return (
              <g
                key={rt.tie.id}
                data-cable-tie-id={rt.tie.id}
                transform={`translate(${rt.tie.x}, ${rt.tie.y}) rotate(${rt.angleDeg})`}
                className={
                  editable
                    ? 'pointer-events-auto cursor-grab active:cursor-grabbing'
                    : 'pointer-events-auto cursor-pointer'
                }
                onMouseEnter={() => setHoveredTieId(rt.tie.id)}
                onMouseLeave={() => setHoveredTieId(null)}
                onMouseDown={(e) => {
                  if (e.button !== 0 || !editable) return;
                  e.stopPropagation();
                  setWireMenu(null);
                  const pt = toCanvasCoords(e.clientX, e.clientY);
                  setDraggingTie({
                    id: rt.tie.id,
                    startX: pt.x,
                    startY: pt.y,
                    originX: rt.tie.x,
                    originY: rt.tie.y,
                    moved: false,
                  });
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const rect = containerRef.current?.getBoundingClientRect();
                  const worldPt = toCanvasCoords(e.clientX, e.clientY);
                  setWireMenu({
                    kind: 'tie',
                    screenX: rect ? e.clientX - rect.left : e.clientX,
                    screenY: rect ? e.clientY - rect.top : e.clientY,
                    worldX: worldPt.x,
                    worldY: worldPt.y,
                    tieId: rt.tie.id,
                  });
                }}
              >
                <title>
                  {`Cable tie (${rt.liveWires.length} wires) · Drag to reposition · Right-click to add tie or untie`}
                </title>
                {/* Invisible wider hit target */}
                <rect x={-halfW - 6} y={-10} width={rt.collarWidth + 22} height={20} fill="transparent" />
                {/* Angled zip-tie tail with crisp dark casing */}
                <line
                  x1={halfW + 3.5}
                  y1={0}
                  x2={halfW + 12}
                  y2={-4.5}
                  stroke="#0b1120"
                  strokeWidth={4}
                  strokeLinecap="round"
                />
                <line
                  x1={halfW + 3.5}
                  y1={0}
                  x2={halfW + 12}
                  y2={-4.5}
                  stroke={isHovered || isDragging ? '#cbd5e1' : '#7b8aa1'}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                />
                {/* Main metallic collar strap */}
                <rect
                  x={-halfW}
                  y={-3.6}
                  width={rt.collarWidth}
                  height={7.2}
                  rx={2.2}
                  fill={isHovered || isDragging ? '#94a3b8' : '#64748b'}
                  stroke="#0b1120"
                  strokeWidth={1.25}
                />
                {/* Top metallic bevel highlight */}
                <line
                  x1={-halfW + 2.2}
                  y1={-1.4}
                  x2={halfW - 2.2}
                  y2={-1.4}
                  stroke="rgba(255,255,255,0.52)"
                  strokeWidth={0.95}
                  strokeLinecap="round"
                />
                {/* Subtle strap grip ribs */}
                <line x1={-halfW + 4} y1={-3} x2={-halfW + 4} y2={3} stroke="rgba(15,23,42,0.38)" strokeWidth={0.8} />
                <line x1={0} y1={-3} x2={0} y2={3} stroke="rgba(15,23,42,0.32)" strokeWidth={0.8} />
                <line x1={halfW - 4.5} y1={-3} x2={halfW - 4.5} y2={3} stroke="rgba(15,23,42,0.38)" strokeWidth={0.8} />
                {/* Ratchet locking head */}
                <rect
                  x={halfW - 1.6}
                  y={-5}
                  width={6.2}
                  height={10}
                  rx={1.4}
                  fill={isHovered || isDragging ? '#cbd5e1' : '#475569'}
                  stroke="#0b1120"
                  strokeWidth={1.25}
                />
                <circle
                  cx={halfW + 1.5}
                  cy={0}
                  r={1.35}
                  fill={isHovered || isDragging ? 'var(--wf-terminal)' : '#0f172a'}
                />
              </g>
            );
          })}

          {drawingWire && (
            <path
              d={
                drawingWire.direction === 'from-input'
                  ? bezierPath(drawingWire.curX, drawingWire.curY, drawingWire.startX, drawingWire.startY)
                  : bezierPath(drawingWire.startX, drawingWire.startY, drawingWire.curX, drawingWire.curY)
              }
              fill="none"
              stroke="var(--wf-wire-active)"
              strokeWidth={2.5}
              strokeDasharray="6 4"
              className="wf-wire-glow"
            />
          )}

          {lasso && (
            <rect
              x={Math.min(lasso.startX, lasso.curX)}
              y={Math.min(lasso.startY, lasso.curY)}
              width={Math.abs(lasso.curX - lasso.startX)}
              height={Math.abs(lasso.curY - lasso.startY)}
              fill="rgba(96, 165, 250, 0.08)"
              stroke="var(--wf-terminal)"
              strokeWidth={1.2}
              strokeDasharray="4 3"
            />
          )}
        </svg>

        {/* Nodes Layer */}
        {nodes.map((node, nodeIdx) => {
          const def = paletteMap.get(node.type);
          const debugMsg = debugByNode[node.id];
          const m = getNodeMetrics(node, def, showInlineParams, uiMode, debugMsg);
          const x = (node.x || 0) - m.w / 2;
          const y = (node.y || 0) - m.h / 2;
          const inLassoPreview =
            lasso !== null &&
            (Math.abs(lasso.curX - lasso.startX) > 5 || Math.abs(lasso.curY - lasso.startY) > 5) &&
            x + m.w >= Math.min(lasso.startX, lasso.curX) &&
            x <= Math.max(lasso.startX, lasso.curX) &&
            y + m.h >= Math.min(lasso.startY, lasso.curY) &&
            y <= Math.max(lasso.startY, lasso.curY);
          const selected =
            selectedIds.includes(node.id) ||
            (lasso?.additive && lasso.baseSelection.includes(node.id)) ||
            inLassoPreview;
          const status = statuses[node.id];
          const style = getNodeStyle(node.type, def);
          const subtitle = getNodeSubtitle(node, def);
          const disabled = Boolean(node.d);

          const startNodeDrag = (e: React.MouseEvent) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            onSelectWire(null);
            let nextSel = selectedIds;
            if (e.shiftKey || e.metaKey || e.ctrlKey) {
              nextSel = selected ? selectedIds.filter((id) => id !== node.id) : [...selectedIds, node.id];
              onSelectNodes(nextSel);
            } else if (!selected) {
              nextSel = [node.id];
              onSelectNodes(nextSel);
            }
            const pt = toCanvasCoords(e.clientX, e.clientY);
            if (!editable) return;
            const origins = nextSel
              .map((id) => nodeMap.get(id))
              .filter(Boolean)
              .map((n) => ({ id: n!.id, x: n!.x || 0, y: n!.y || 0 }));
            dragMovedRef.current = false;
            dragDeltaRef.current = { dx: 0, dy: 0 };
            setDraggingNodes({ startX: pt.x, startY: pt.y, origins, moved: false });
          };

          const nodePulseTs = runtimeRunning ? nodePulses[node.id] : undefined;
          const isNodeBlinking = Boolean(nodePulseTs && Date.now() - nodePulseTs < 350);

          if (node.type === 'junction') {
            return (
              <div
                key={node.id}
                onMouseDown={startNodeDrag}
                onMouseUp={() => {
                  if (editable && drawingWire && drawingWire.fromId !== node.id) {
                    if (drawingWire.direction === 'from-input') {
                      onConnect(node.id, 0, drawingWire.fromId);
                    } else {
                      onConnect(drawingWire.fromId, drawingWire.port, node.id);
                    }
                    setDrawingWire(null);
                  }
                }}
                className={`absolute rounded-[2px] border flex items-center justify-center wf-node-terminal ${
                  editable ? 'cursor-move' : 'cursor-pointer'
                } ${selected ? 'border-white ring-2 ring-white/30' : 'border-black/40'}`}
                style={{
                  left: x,
                  top: y,
                  width: m.w,
                  height: m.h,
                  ...(dragPreview?.ids.has(node.id)
                    ? {
                        transform: `translate3d(${dragPreview.dx}px, ${dragPreview.dy}px, 0)`,
                        willChange: 'transform',
                      }
                    : {}),
                }}
              >
                {isNodeBlinking && (
                  <div
                    key={nodePulseTs}
                    className="pointer-events-none absolute -inset-[2px] rounded-[3px] wf-node-blink-green z-20"
                  />
                )}
                <div
                  onMouseDown={(e) => {
                    if (!editable) return;
                    e.stopPropagation();
                    const p = getOutputPortPos(node, 0, def, showInlineParams, uiMode, debugMsg);
                    setDrawingWire({
                      fromId: node.id,
                      port: 0,
                      startX: p.x,
                      startY: p.y,
                      curX: p.x,
                      curY: p.y,
                    });
                  }}
                  title={editable ? 'Drag to connect' : 'Press Stop to edit wires'}
                  className={`w-full h-full ${editable ? 'cursor-crosshair' : 'cursor-pointer'}`}
                />
              </div>
            );
          }

          const isComment = node.type === 'comment';
          const commentBg = isComment ? String(node.bgColor || '').trim() : '';
          const commentTextColor = isComment
            ? String(node.textColor || '').trim() ||
              (commentBg ? getContrastTextForBg(commentBg) : undefined)
            : undefined;
          const commentText = isComment ? getCommentDisplayText(node) : '';
          const canFire = def?.button?.action === 'inject' || def?.button?.action === 'ui-click';
          const isDebug = def?.button?.action === 'debug-toggle';
          const debugActive = node.active !== false;
          const headerTitle = (node.name && String(node.name).trim())
            ? String(node.name)
            : `${node.type.replace('ui_', '').toUpperCase()} ${nodeIdx + 1}`;

          return (
            <div
              key={node.id}
              onMouseDown={startNodeDrag}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onOpenEditor(node.id);
              }}
              onMouseUp={() => {
                if (drawingWire && drawingWire.fromId !== node.id) {
                  if (drawingWire.direction === 'from-input' && m.outputs > 0) {
                    onConnect(node.id, 0, drawingWire.fromId);
                    setDrawingWire(null);
                  } else if (drawingWire.direction !== 'from-input' && m.inputs > 0) {
                    onConnect(drawingWire.fromId, drawingWire.port, node.id);
                    setDrawingWire(null);
                  }
                }
              }}
              className={`absolute ${dragPreview?.ids.has(node.id) ? '' : 'transition-shadow'} ${
                isComment
                  ? 'border rounded-[2px]'
                  : uiMode === 'card'
                  ? 'border bg-[var(--wf-node-bg)] rounded-[6px]'
                  : !showInlineParams
                  ? `border-0 rounded-[6px] ${
                      selected
                        ? status?.fill === 'red'
                          ? 'wf-node-tile-selected-error'
                          : 'wf-node-tile-selected'
                        : ''
                    }`
                  : 'wf-node-tile-shadow border bg-[var(--wf-node-bg)] rounded-[9px]'
              } ${
                editable ? 'cursor-move' : 'cursor-pointer'
              } ${
                selected
                  ? status?.fill === 'red'
                    ? 'border-red-500 ring-2 ring-red-500/80 shadow-[0_0_16px_rgba(239,68,68,0.55)]'
                    : uiMode === 'card'
                    ? 'border-[#4ea1ff] ring-1 ring-[#4ea1ff]/60 shadow-[0_4px_18px_rgba(0,0,0,0.45)]'
                    : showInlineParams || isComment
                    ? 'border-[var(--wf-terminal)] ring-2 ring-[var(--wf-terminal)]/75 shadow-[0_0_16px_var(--wf-terminal-glow)]'
                    : ''
                  : status?.fill === 'red'
                  ? 'border-red-500/75 hover:border-red-400 shadow-[0_0_10px_rgba(239,68,68,0.3)]'
                  : uiMode === 'card' && !isComment
                  ? 'border-[var(--wf-node-border)] hover:border-[#606068] shadow-[0_4px_14px_rgba(0,0,0,0.38)]'
                  : isComment || showInlineParams
                  ? 'border-[var(--wf-node-border)] hover:border-[var(--wf-border-strong)]'
                  : ''
              } ${disabled ? 'opacity-50 border-dashed' : ''}`}
              style={{
                left: x,
                top: y,
                width: m.w,
                height: m.h,
                ...(dragPreview?.ids.has(node.id)
                  ? {
                      transform: `translate3d(${dragPreview.dx}px, ${dragPreview.dy}px, 0)`,
                      willChange: 'transform',
                    }
                  : {}),
                ...(isComment
                  ? {
                      backgroundColor: commentBg || 'var(--wf-node-bg)',
                      color: commentTextColor || 'var(--wf-text)',
                      borderColor: selected ? undefined : commentBg ? 'rgba(0,0,0,0.28)' : undefined,
                    }
                  : {}),
              }}
            >
              {isNodeBlinking && (
                <div
                  key={nodePulseTs}
                  className={`pointer-events-none absolute -inset-[2px] wf-node-blink-green z-20 ${
                    isComment ? 'rounded-[3px]' : uiMode === 'card' ? 'rounded-[7px]' : 'rounded-[10px]'
                  }`}
                />
              )}
              {/* Plain Rectangle Comment Node (all themes & modes) */}
              {isComment ? (
                <div
                  className={`w-full h-full px-3 py-2 flex items-center gap-2 text-[12px] font-sans leading-[16px] ${
                    showInlineParams || uiMode === 'card' ? '' : 'border-l-[3px] border-l-[var(--wf-terminal)]'
                  }`}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (editable) {
                      commentBackupRef.current = commentText;
                      onSelectNodes([node.id]);
                      setEditingCommentId(node.id);
                    } else {
                      onOpenEditor(node.id);
                    }
                  }}
                >
                  {!showInlineParams && uiMode !== 'card' && (
                    <NodeIcon name={def?.icon || 'box'} className="w-4 h-4 shrink-0 opacity-45" />
                  )}
                  {editingCommentId === node.id ? (
                    <textarea
                      ref={commentInputRef}
                      value={String(node.info ?? '')}
                      placeholder="Write text… (Shift+Enter for new line, Enter to save)"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        onInlineParamChange(node.id, 'info', e.target.value);
                      }}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter' && e.shiftKey) {
                          e.preventDefault();
                          const el = e.currentTarget;
                          const start = el.selectionStart ?? el.value.length;
                          const end = el.selectionEnd ?? start;
                          const next = `${el.value.slice(0, start)}\n${el.value.slice(end)}`;
                          onInlineParamChange(node.id, 'info', next);
                          requestAnimationFrame(() => {
                            el.focus();
                            el.setSelectionRange(start + 1, start + 1);
                          });
                        } else if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          setEditingCommentId(null);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          onInlineParamChange(node.id, 'info', commentBackupRef.current);
                          setEditingCommentId(null);
                        }
                      }}
                      onBlur={() => setEditingCommentId(null)}
                      className="w-full h-full bg-transparent text-[12px] font-sans leading-[16px] resize-none overflow-hidden focus:outline-none whitespace-pre-wrap break-words"
                      style={{ color: commentTextColor || 'var(--wf-text)' }}
                    />
                  ) : (
                    <div
                      className={`w-full whitespace-pre-wrap break-words select-none ${
                        commentText ? '' : 'opacity-55'
                      }`}
                    >
                      {commentText || 'Double-click to edit'}
                    </div>
                  )}
                </div>
              ) : uiMode === 'card' ? (
                <>
                  {/* Card Header: small colored icon badge + title + optional Clear / on-off */}
                  <div
                    className="flex items-center justify-between gap-2 px-2.5 border-b border-[var(--wf-node-divider)] select-none"
                    style={{ height: CARD_HEADER_H }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className="w-[18px] h-[18px] rounded-[3px] shrink-0 flex items-center justify-center"
                        style={{ background: style.headerBg, color: style.headerText }}
                      >
                        <NodeIcon name={def?.icon || 'box'} className="w-3 h-3" />
                      </div>
                      <span className="text-[11.5px] font-semibold text-[var(--wf-text)] truncate">
                        {headerTitle}
                      </span>
                    </div>
                    {isDebug && (
                      <div className="flex items-center gap-1 shrink-0">
                        {debugMsg && (
                          <button
                            type="button"
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onClearNodeDebug?.(node.id);
                            }}
                            className="h-[18px] px-1.5 rounded-[3px] text-[9.5px] font-medium text-[var(--wf-text-muted)] bg-black/25 hover:bg-black/40 hover:text-[var(--wf-text)] cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                        <button
                          type="button"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleDebug(node.id);
                          }}
                          className={`h-[18px] px-1.5 rounded-[3px] text-[9.5px] font-medium cursor-pointer ${
                            debugActive
                              ? 'bg-[#22c55e]/20 text-[#4ade80]'
                              : 'bg-black/30 text-[var(--wf-text-subtle)]'
                          }`}
                        >
                          {debugActive ? 'on' : 'off'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Named Input / Output Port Rows */}
                  <div className="relative pt-[2px]" style={{ height: m.portAreaH }}>
                    {m.inputs > 0 && (
                      <span className="absolute left-2.5 top-[3px] text-[10px] font-medium text-[var(--wf-text-muted)] truncate max-w-[90px]">
                        {getCardInputLabel(node, def)}
                      </span>
                    )}
                    {m.outputs > 0 &&
                      getCardOutputLabels(node, def, m.outputs).map((lbl, portIdx) => (
                        <span
                          key={portIdx}
                          style={{ top: 3 + portIdx * CARD_PORT_ROW_H }}
                          className="absolute right-2.5 text-[10px] font-medium text-[var(--wf-text-muted)] truncate max-w-[130px] text-right"
                        >
                          {lbl}
                        </span>
                      ))}
                  </div>

                  {/* Card Live Inline Previews */}
                  {node.type === 'debug' && debugMsg && (
                    <div className="mx-2 mb-1.5 p-1.5 rounded-[4px] bg-[var(--wf-input-bg)] border border-[var(--wf-border)] font-mono text-[9.5px] leading-[1.35] text-[#cbd5e1] overflow-hidden h-[76px] whitespace-pre-wrap break-all">
                      {formatDebugCardPreview(debugMsg)}
                    </div>
                  )}
                  {(node.type === 'function' ||
                    node.type === 'powershell' ||
                    node.type === 'script' ||
                    node.type === 'template') &&
                    getCardCodePreview(node) && (
                      <div className="mx-2 mb-1.5 p-1.5 rounded-[4px] bg-[var(--wf-input-bg)] border border-[var(--wf-border)] font-mono text-[9.5px] leading-[1.35] text-[#e5e7eb] overflow-hidden h-[66px] whitespace-pre-wrap break-all">
                        {getCardCodePreview(node)}
                      </div>
                    )}
                  {(node.type === 'http in' ||
                    node.type === 'http request' ||
                    node.type === 'rest api') && (
                    <div className="mx-2 mb-1.5 flex items-center gap-1.5 h-[26px] px-1.5 rounded-[4px] bg-[var(--wf-input-bg)] border border-[var(--wf-border)] overflow-hidden">
                      <span
                        className="px-1.5 py-0.5 rounded-[2px] text-[9px] font-bold uppercase text-white shrink-0"
                        style={{
                          backgroundColor: getHttpMethodColor(String(node.method || 'GET')),
                        }}
                      >
                        {String(node.method || 'GET').toUpperCase()}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--wf-text-muted)] truncate">
                        {String(node.url || node.baseUrl || '/path')}
                      </span>
                    </div>
                  )}
                  {(node.type === 'inject' || node.type === 'ui_button') && (
                    <div className="mx-2 mb-1.5">
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onInject(node.id);
                        }}
                        className="w-full h-[26px] rounded-[4px] bg-[#1e1e1f] hover:bg-[#343438] border border-[var(--wf-border-strong)] text-[11px] font-medium text-[var(--wf-text)] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Play className="w-2.5 h-2.5 fill-current text-[#4ade80]" />
                        <span>Run</span>
                      </button>
                    </div>
                  )}
                  {(node.type === 'file' ||
                    node.type === 'file in' ||
                    node.type === 'excel in' ||
                    node.type === 'excel out') && (
                    <div className="mx-2 mb-1.5 px-2 h-[24px] flex items-center gap-1.5 rounded-[4px] bg-[var(--wf-input-bg)] border border-[var(--wf-border)] font-mono text-[9.5px] text-[var(--wf-text-muted)] truncate">
                      <span className="text-[#4ade80] shrink-0">
                        {String(node.filenameType || 'str') === 'str'
                          ? 'path'
                          : String(node.filenameType)}
                      </span>
                      <span className="truncate">{String(node.filename || 'msg.filename')}</span>
                    </div>
                  )}
                </>
              ) : !showInlineParams ? (
                <CompactNodeBody
                  style={nodeStyle}
                  color={style.headerBg}
                  icon={def?.icon || 'box'}
                  label={getNodeLabel(node)}
                  type={node.type.replace('ui_', '')}
                />
              ) : (
                <>
                  {/* Split Header Strip: Dark charcoal icon cap + colored label */}
                  <div
                    className="flex items-center overflow-hidden rounded-t-[8px] border-b border-black/25 select-none"
                    style={{ height: HEADER_HEIGHT }}
                  >
                    <div
                      className="wf-node-icon-cap w-[32px] h-full shrink-0 flex items-center justify-center bg-[#2f3033]"
                      style={{ color: style.headerBg }}
                    >
                      <NodeIcon name={def?.icon || 'box'} className="w-3.5 h-3.5 shrink-0" />
                    </div>
                    <div
                      className="wf-node-color-bg flex-1 min-w-0 h-full flex items-center justify-between gap-1.5 px-2.5"
                      style={{
                        background: style.headerBg,
                        color: style.headerText,
                      }}
                    >
                      <span className="text-[11px] font-bold tracking-[0.04em] truncate uppercase">
                        {headerTitle}
                      </span>

                      {isDebug && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleDebug(node.id);
                          }}
                          title={debugActive ? 'Disable debug output' : 'Enable debug output'}
                          className={`h-[18px] px-1.5 rounded-[3px] text-[10px] font-semibold tracking-tight shrink-0 transition-colors ${
                            debugActive
                              ? 'bg-black/20 hover:bg-black/35'
                              : 'bg-black/40 opacity-75 hover:bg-black/50'
                          }`}
                        >
                          {debugActive ? 'on' : 'off'}
                        </button>
                      )}

                      {canFire && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onInject(node.id);
                          }}
                          title="Trigger flow message"
                          className="flex items-center gap-1 h-[18px] px-1.5 rounded-[3px] bg-black/20 hover:bg-black/35 active:scale-95 text-[10px] font-semibold tracking-tight shrink-0 transition-all"
                        >
                          <Play className="w-2.5 h-2.5 fill-current" />
                          <span>fire</span>
                        </button>
                      )}

                      {def?.source === 'npm' && !canFire && (
                        <span className="text-[9px] font-mono opacity-80 shrink-0">npm</span>
                      )}
                    </div>
                  </div>

                  {/* Subtitle */}
                  <div
                    className="px-2 flex items-center text-[11px] font-mono text-[var(--wf-text-muted)] truncate"
                    style={{ height: SUBTITLE_HEIGHT }}
                  >
                    {subtitle}
                  </div>

                  {/* Port Labels Row Area */}
                  {(
                    <div
                      className="relative border-t border-dashed border-[var(--wf-node-divider)]"
                      style={{ height: m.portAreaH }}
                    >
                      {m.inputs > 0 && (
                        <span className="absolute left-2.5 top-[4px] text-[10px] font-mono font-medium text-[var(--wf-text-muted)]">
                          IN
                        </span>
                      )}

                      {m.outputs > 0 &&
                        Array.from({ length: m.outputs }).map((_, portIdx) => (
                          <span
                            key={portIdx}
                            style={{ top: 4 + portIdx * PORT_ROW_HEIGHT }}
                            className="absolute right-2.5 text-[10px] font-mono font-medium text-[var(--wf-text-muted)]"
                          >
                            {m.outputs === 1 ? 'OUT' : `OUT ${portIdx + 1}`}
                          </span>
                        ))}
                    </div>
                  )}
                </>
              )}

              {/* Inline Editable Parameters (toggled by header Params switch) */}
              {m.params.length > 0 && (
                <div className="px-2 pt-1.5 pb-1.5 border-t border-dashed border-[var(--wf-node-divider)] space-y-1">
                  {m.params.map((p) => {
                    const rawVal =
                      p.valueOverride !== undefined
                        ? p.valueOverride
                        : node[p.key] === undefined || node[p.key] === null
                        ? ''
                        : String(node[p.key]);
                    return (
                      <div key={p.key} className="flex items-center gap-1.5 h-[21px]">
                        <span className="w-[46px] shrink-0 text-[9.5px] font-mono uppercase text-[var(--wf-text-subtle)] truncate">
                          {p.label}
                        </span>
                        <input
                          type={p.isPassword && rawVal ? 'password' : 'text'}
                          readOnly={p.readOnly || !editable}
                          value={rawVal}
                          placeholder={
                            p.isPassword
                              ? 'eg: (••••••)'
                              : p.placeholder
                              ? /^eg:/i.test(p.placeholder)
                                ? p.placeholder
                                : `eg: (${p.placeholder})`
                              : `eg: (${p.label.toLowerCase()})`
                          }
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            if (editable && !p.readOnly) onInlineParamChange(node.id, p.key, e.target.value);
                          }}
                          title={
                            p.isPassword
                              ? 'Open node properties to edit secret'
                              : !editable
                              ? 'Press Stop to edit parameters'
                              : undefined
                          }
                          className={`flex-1 min-w-0 h-[20px] px-1.5 text-[10.5px] font-mono rounded-[1px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic focus:outline-none focus:border-[var(--wf-terminal)] ${
                            !editable || p.readOnly ? 'opacity-75 cursor-default' : ''
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Compact mode: run button and debug switch sit outside the node */}
              {!showInlineParams && uiMode !== 'card' && (canFire || isDebug) && (
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onMouseUp={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isDebug) onToggleDebug(node.id);
                    else onInject(node.id);
                  }}
                  title={isDebug ? (debugActive ? 'Disable debug output' : 'Enable debug output') : 'Trigger flow message'}
                  aria-label={isDebug ? 'Toggle debug output' : 'Trigger flow message'}
                  aria-pressed={isDebug ? debugActive : undefined}
                  className={`absolute top-1/2 -translate-y-1/2 flex items-center border cursor-pointer active:scale-95 transition-transform w-6 h-6 rounded-[3px] justify-center hover:scale-110 ${
                    isDebug && !debugActive ? 'bg-[var(--wf-node-bg)] opacity-70' : 'bg-[var(--wf-node-bg)]'
                  }`}
                  style={{
                    borderColor: style.headerBg,
                    color: style.headerBg,
                    ...(isDebug && debugActive
                      ? { background: `color-mix(in srgb, ${style.headerBg} 30%, var(--wf-node-bg))` }
                      : {}),
                    ...(canFire && m.inputs === 0 ? { left: -30 } : { right: -30 }),
                  }}
                >
                  {isDebug ? (
                    <span
                      className="w-2.5 h-2.5 rounded-[1px]"
                      style={{
                        background: debugActive ? style.headerBg : 'var(--wf-wire)',
                        opacity: debugActive ? 1 : 0.45,
                      }}
                    />
                  ) : (
                    <Play className="w-2.5 h-2.5 fill-current" />
                  )}
                </button>
              )}

              {/* Glowing Left Input Terminal Pin */}
              {m.inputs > 0 && (
                <div
                  onMouseDown={(e) => {
                    if (!editable) return;
                    e.stopPropagation();
                    const p = getInputPortPos(node, def, showInlineParams, uiMode, debugMsg);
                    setDrawingWire({
                      fromId: node.id,
                      port: 0,
                      direction: 'from-input',
                      startX: p.x,
                      startY: p.y,
                      curX: p.x,
                      curY: p.y,
                    });
                  }}
                  onMouseUp={(e) => {
                    e.stopPropagation();
                    if (editable && drawingWire) {
                      if (drawingWire.direction !== 'from-input') {
                        if (drawingWire.fromId === '__sf_in__') {
                          onSubflowConnectInput?.(node.id);
                        } else if (drawingWire.fromId !== node.id) {
                          onConnect(drawingWire.fromId, drawingWire.port, node.id);
                        }
                      }
                      setDrawingWire(null);
                    }
                  }}
                  title={editable ? 'Drag from IN to connect' : 'Press Stop to edit wires'}
                  style={{
                    top:
                      uiMode === 'card'
                        ? m.portAreaTop + 11
                        : !showInlineParams
                        ? Math.round(m.h / 2)
                        : m.portAreaTop + 12,
                  }}
                  className={`absolute -left-[5px] -translate-y-1/2 border border-black/40 transition-transform ${
                    uiMode === 'card'
                      ? 'w-[9px] h-[9px] rounded-full bg-[#44d07c]'
                      : !showInlineParams
                      ? 'w-[10px] h-[10px] rounded-full bg-[var(--wf-node-bg)] !border-2 !border-[var(--wf-wire)]'
                      : 'w-[11px] h-[11px] rounded-[2px] wf-node-terminal -left-[6px]'
                  } ${
                    editable
                      ? drawingWire && drawingWire.direction !== 'from-input' && drawingWire.fromId !== node.id
                        ? 'scale-125 cursor-crosshair'
                        : 'hover:scale-125 cursor-crosshair'
                      : 'cursor-default'
                  }`}
                />
              )}

              {/* Glowing Right Output Terminal Pin(s) */}
              {m.outputs > 0 &&
                Array.from({ length: m.outputs }).map((_, portIdx) => (
                  <div
                    key={portIdx}
                    onMouseDown={(e) => {
                      if (!editable) return;
                      e.stopPropagation();
                      const p = getOutputPortPos(node, portIdx, def, showInlineParams, uiMode, debugMsg);
                      setDrawingWire({
                        fromId: node.id,
                        port: portIdx,
                        direction: 'from-output',
                        startX: p.x,
                        startY: p.y,
                        curX: p.x,
                        curY: p.y,
                      });
                    }}
                    onMouseUp={(e) => {
                      e.stopPropagation();
                      if (editable && drawingWire) {
                        if (drawingWire.direction === 'from-input' && drawingWire.fromId !== node.id) {
                          onConnect(node.id, portIdx, drawingWire.fromId);
                        }
                        setDrawingWire(null);
                      }
                    }}
                    title={
                      editable
                        ? m.outputs > 1
                          ? `Drag from OUT ${portIdx + 1}`
                          : 'Drag from OUT to connect'
                        : 'Press Stop to edit wires'
                    }
                    style={{
                      top:
                        uiMode === 'card'
                          ? m.portAreaTop + 11 + portIdx * CARD_PORT_ROW_H
                          : !showInlineParams
                          ? m.outputs <= 1
                            ? Math.round(m.h / 2)
                            : m.portAreaTop + Math.round(COMPACT_PORT_STEP / 2) + portIdx * COMPACT_PORT_STEP
                          : m.portAreaTop + 12 + portIdx * PORT_ROW_HEIGHT,
                    }}
                    className={`absolute -translate-y-1/2 border border-black/40 transition-transform ${
                      uiMode === 'card'
                        ? '-right-[5px] w-[9px] h-[9px] rounded-full bg-[#44d07c]'
                        : !showInlineParams
                        ? '-right-[5px] w-[10px] h-[10px] rounded-full bg-[var(--wf-node-bg)] !border-2 !border-[var(--wf-wire)]'
                        : '-right-[6px] w-[11px] h-[11px] rounded-[2px] wf-node-terminal'
                    } ${
                      editable
                        ? drawingWire && drawingWire.direction === 'from-input' && drawingWire.fromId !== node.id
                          ? 'scale-125 cursor-crosshair'
                          : 'cursor-crosshair hover:scale-125'
                        : 'cursor-default'
                    }`}
                  />
                ))}

              {/* Compact mode: bare text readout with small rectangle indicator under the node. */}
              {!showInlineParams && uiMode !== 'card' && !isComment && (status?.text || readings[node.id]) && (
                <div
                  className={`absolute left-1/2 -translate-x-1/2 top-full w-max ${nodeStyle === 'hex' ? 'mt-[16px]' : 'mt-1'} flex items-center gap-1.5 whitespace-nowrap pointer-events-none`}
                  title={status?.text || readings[node.id]}
                >
                  <span
                    className="w-2 h-1.5 rounded-[1px] shrink-0 border"
                    style={{
                      borderColor: status?.text
                        ? STATUS_FILL_MAP[status.fill || 'grey'] || '#6b7280'
                        : style.headerBg,
                      background:
                        status?.text && status.shape === 'ring'
                          ? 'transparent'
                          : status?.text
                          ? STATUS_FILL_MAP[status.fill || 'grey'] || '#6b7280'
                          : style.headerBg,
                    }}
                  />
                  <span className="text-[10px] font-mono text-[var(--wf-text-muted)] whitespace-nowrap">
                    {status?.text || readings[node.id]}
                  </span>
                </div>
              )}

              {/* Live status readout underneath node */}
              {(showInlineParams || uiMode === 'card') && status && status.text && (
                <div className="absolute left-0 top-full mt-1 flex items-center gap-1.5 whitespace-nowrap pointer-events-none">
                  <span
                    className="w-2 h-2 rounded-[1px] shrink-0"
                    style={{
                      backgroundColor:
                        status.shape === 'ring' ? 'transparent' : STATUS_FILL_MAP[status.fill || 'grey'] || '#6b7280',
                      border: `1.5px solid ${STATUS_FILL_MAP[status.fill || 'grey'] || '#6b7280'}`,
                    }}
                  />
                  <span className="text-[10px] font-mono text-[var(--wf-text-muted)] whitespace-nowrap">
                    {status.text}
                  </span>
                </div>
              )}
            </div>
          );
        })}

        {/* Node-RED Subflow virtual Input / Output / Status terminal pills */}
        {activeSubflow &&
          (activeSubflow.in || []).map((inPort, idx) => (
            <div
              key={`sf-port-in-${idx}`}
              style={{ left: inPort.x - 36, top: inPort.y - 15 }}
              onMouseDown={(e) => {
                if (!editable) return;
                e.stopPropagation();
                setDraggingSfPort({
                  kind: 'in',
                  index: idx,
                  startX: e.clientX,
                  startY: e.clientY,
                  originX: inPort.x,
                  originY: inPort.y,
                });
              }}
              className="absolute w-[72px] h-[30px] rounded-[4px] border-2 border-[#DDAA99] bg-[#2a2220] text-[#f5e1da] text-[11px] font-semibold flex items-center justify-center shadow-lg cursor-move select-none"
              title="Subflow Input port — drag box to move, drag right dot to wire"
            >
              <span>in</span>
              <div
                onMouseDown={(e) => {
                  if (!editable) return;
                  e.stopPropagation();
                  setDrawingWire({
                    fromId: '__sf_in__',
                    port: idx,
                    direction: 'from-output',
                    startX: inPort.x + 36,
                    startY: inPort.y,
                    curX: inPort.x + 36,
                    curY: inPort.y,
                  });
                }}
                onMouseUp={(e) => {
                  e.stopPropagation();
                  if (editable && drawingWire && drawingWire.direction === 'from-input') {
                    onSubflowConnectInput?.(drawingWire.fromId);
                    setDrawingWire(null);
                  }
                }}
                title="Drag to connect subflow input to a node"
                className={`absolute -right-[7px] top-1/2 -translate-y-1/2 w-[12px] h-[12px] rounded-[2px] bg-[#DDAA99] border border-black/50 cursor-crosshair transition-transform ${
                  drawingWire && drawingWire.direction === 'from-input' ? 'scale-125' : 'hover:scale-125'
                }`}
              />
            </div>
          ))}

        {activeSubflow &&
          (activeSubflow.out || []).map((outPort, idx) => (
            <div
              key={`sf-port-out-${idx}`}
              style={{ left: outPort.x - 36, top: outPort.y - 15 }}
              onMouseDown={(e) => {
                if (!editable) return;
                e.stopPropagation();
                setDraggingSfPort({
                  kind: 'out',
                  index: idx,
                  startX: e.clientX,
                  startY: e.clientY,
                  originX: outPort.x,
                  originY: outPort.y,
                });
              }}
              className="absolute w-[72px] h-[30px] rounded-[4px] border-2 border-[#DDAA99] bg-[#2a2220] text-[#f5e1da] text-[11px] font-semibold flex items-center justify-center shadow-lg cursor-move select-none"
              title={`Subflow Output ${idx + 1} — drop wire on left dot to connect`}
            >
              <div
                onMouseUp={(e) => {
                  e.stopPropagation();
                  if (editable && drawingWire && drawingWire.fromId !== '__sf_in__' && drawingWire.direction !== 'from-input') {
                    onSubflowConnectOutput?.(idx, drawingWire.fromId, drawingWire.port);
                    setDrawingWire(null);
                  }
                }}
                title={`Drop wire here for Output ${idx + 1}`}
                className={`absolute -left-[7px] top-1/2 -translate-y-1/2 w-[12px] h-[12px] rounded-[2px] bg-[#DDAA99] border border-black/50 cursor-crosshair transition-transform ${
                  drawingWire && drawingWire.fromId !== '__sf_in__' && drawingWire.direction !== 'from-input' ? 'scale-125' : 'hover:scale-125'
                }`}
              />
              <span>out {idx + 1}</span>
            </div>
          ))}

        {activeSubflow?.status && (
          <div
            style={{ left: activeSubflow.status.x - 36, top: activeSubflow.status.y - 15 }}
            onMouseDown={(e) => {
              if (!editable) return;
              e.stopPropagation();
              setDraggingSfPort({
                kind: 'status',
                index: 0,
                startX: e.clientX,
                startY: e.clientY,
                originX: activeSubflow.status!.x,
                originY: activeSubflow.status!.y,
              });
            }}
            className="absolute w-[72px] h-[30px] rounded-[4px] border-2 border-dashed border-[#94a3b8] bg-[#141820] text-[#cbd5e1] text-[11px] font-semibold flex items-center justify-center shadow-lg cursor-move select-none"
            title="Subflow Status port — drop wire on left dot to report instance status"
          >
            <div
              onMouseUp={(e) => {
                e.stopPropagation();
                if (editable && drawingWire && drawingWire.fromId !== '__sf_in__' && drawingWire.direction !== 'from-input') {
                  onSubflowConnectStatus?.(drawingWire.fromId, drawingWire.port);
                  setDrawingWire(null);
                }
              }}
              className={`absolute -left-[7px] top-1/2 -translate-y-1/2 w-[12px] h-[12px] rounded-[2px] bg-[#94a3b8] border border-black/50 cursor-crosshair transition-transform ${
                drawingWire && drawingWire.fromId !== '__sf_in__' && drawingWire.direction !== 'from-input' ? 'scale-125' : 'hover:scale-125'
              }`}
            />
            <span>status</span>
          </div>
        )}
      </div>

      {/* Empty state */}
      {nodes.length === 0 && !activeSubflow && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="text-center px-6 py-4 rounded-[2px] border border-dashed border-[var(--wf-border-strong)] bg-[var(--wf-panel)]/90">
            <p className="text-sm font-medium text-[var(--wf-text)]">Empty flow tab</p>
            <p className="text-xs text-[var(--wf-text-subtle)] mt-1">
              Drag any node block from the left palette or double-click to add it.
            </p>
          </div>
        </div>
      )}

      {/* Compact Zoom / Grid controls */}
      <div className="absolute bottom-3 right-3 flex items-center gap-0.5 p-1 rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-panel)]/95">
        <button
          type="button"
          onClick={() =>
            setGridMode((g) => (g === 'lines' ? 'dots' : g === 'dots' ? 'empty' : 'lines'))
          }
          title={
            gridMode === 'lines'
              ? 'Grid: Lines (click for Dots)'
              : gridMode === 'dots'
              ? 'Grid: Dots (click for Empty)'
              : 'Grid: Empty (click for Lines)'
          }
          className={`w-7 h-7 flex items-center justify-center rounded-[2px] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)] ${
            gridMode === 'empty'
              ? 'text-[var(--wf-text-subtle)] opacity-60'
              : 'text-[var(--wf-text-muted)]'
          }`}
        >
          <Grid3X3 className="w-3.5 h-3.5" />
        </button>
        <div className="w-px h-4 bg-[var(--wf-border)] mx-0.5" />
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.1).toFixed(2))))}
          title="Zoom out"
          className="w-7 h-7 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)]"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <span className="w-11 text-center text-[11px] font-mono tabular-nums text-[var(--wf-text-muted)]">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2, Number((z + 0.1).toFixed(2))))}
          title="Zoom in"
          className="w-7 h-7 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)]"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleFitView}
          title="Fit all nodes in view"
          className="w-7 h-7 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)]"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
      {/* Right-click context menu for wires & cable ties */}
      {wireMenu && (
        <div
          data-wire-context-menu="true"
          style={{
            left: Math.min(wireMenu.screenX, (containerRef.current?.clientWidth || 800) - 210),
            top: Math.min(wireMenu.screenY, (containerRef.current?.clientHeight || 600) - 160),
          }}
          className="absolute z-50 min-w-[196px] py-1 rounded-[4px] border border-[var(--wf-border-strong)] bg-[var(--wf-panel)] shadow-2xl text-xs"
          onMouseDown={(e) => e.stopPropagation()}
        >
          {wireMenu.kind === 'wire' ? (
            (() => {
              const targetKeys =
                selectedWireKeys.length > 0
                  ? selectedWireKeys
                  : wireMenu.wireKey
                  ? [wireMenu.wireKey]
                  : [];
              const anyTied = cableTies.some((t) => t.wires.some((k) => targetKeys.includes(k)));
              const canTie = editable && targetKeys.length >= 2 && Boolean(onChangeCableTies);
              return (
                <>
                  <button
                    type="button"
                    disabled={!canTie}
                    onClick={() => handleTieSelectedWires(targetKeys, wireMenu.worldX, wireMenu.worldY)}
                    className="w-full h-8 px-3 flex items-center gap-2 text-left text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[var(--wf-text)] disabled:cursor-not-allowed transition-colors"
                  >
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {targetKeys.length >= 2
                        ? `Tie wires (${targetKeys.length})`
                        : 'Select 2+ wires to tie'}
                    </span>
                  </button>
                  {anyTied && (
                    <button
                      type="button"
                      disabled={!editable}
                      onClick={() => handleUntieWires(targetKeys)}
                      className="w-full h-8 px-3 flex items-center gap-2 text-left text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                    >
                      <Unlink2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {targetKeys.length > 1
                          ? `Untie selected (${targetKeys.length})`
                          : 'Untie wire'}
                      </span>
                    </button>
                  )}
                  {editable && onDeleteWires && (
                    <>
                      <div className="my-1 border-t border-[var(--wf-border)]" />
                      <button
                        type="button"
                        onClick={() => {
                          const refs = targetKeys
                            .map((k) => wires.find((w) => w.key === k))
                            .filter((w): w is NonNullable<typeof w> => Boolean(w))
                            .map((w) => ({ from: w.from, port: w.port, to: w.to }));
                          if (refs.length > 0) onDeleteWires(refs);
                          setSelectedWireKeys([]);
                          setWireMenu(null);
                        }}
                        className="w-full h-8 px-3 flex items-center gap-2 text-left text-red-400 hover:bg-red-500/15 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {targetKeys.length > 1
                            ? `Delete wires (${targetKeys.length})`
                            : 'Delete wire'}
                        </span>
                      </button>
                    </>
                  )}
                  {!editable && (
                    <div className="px-3 py-1.5 border-t border-[var(--wf-border)] text-[10px] text-[var(--wf-text-muted)]">
                      Press Stop to edit ties
                    </div>
                  )}
                </>
              );
            })()
          ) : (
            (() => {
              const targetTie = resolvedTies.find((rt) => rt.tie.id === wireMenu.tieId);
              if (!targetTie) return null;
              return (
                <>
                  <button
                    type="button"
                    disabled={!editable}
                    onClick={() => {
                      const candA = {
                        x: targetTie.tie.x + targetTie.tangent.x * 46,
                        y: targetTie.tie.y + targetTie.tangent.y * 46,
                      };
                      const candB = {
                        x: targetTie.tie.x - targetTie.tangent.x * 46,
                        y: targetTie.tie.y - targetTie.tangent.y * 46,
                      };
                      const distToNearest = (pt: { x: number; y: number }) =>
                        resolvedTies.reduce(
                          (min, rt) => Math.min(min, Math.hypot(rt.tie.x - pt.x, rt.tie.y - pt.y)),
                          Infinity,
                        );
                      const chosen = distToNearest(candA) >= distToNearest(candB) ? candA : candB;
                      handleTieSelectedWires(targetTie.liveWires, chosen.x, chosen.y);
                    }}
                    className="w-full h-8 px-3 flex items-center gap-2 text-left text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                  >
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Add tie on bundle</span>
                  </button>
                  <button
                    type="button"
                    disabled={!editable}
                    onClick={() => handleRemoveTie(targetTie.tie.id)}
                    className="w-full h-8 px-3 flex items-center gap-2 text-left text-[var(--wf-text)] hover:bg-[var(--wf-terminal)]/15 hover:text-[var(--wf-terminal)] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                  >
                    <Unlink2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Remove this tie</span>
                  </button>
                  <div className="my-1 border-t border-[var(--wf-border)]" />
                  <button
                    type="button"
                    disabled={!editable}
                    onClick={() => handleUntieBundle(targetTie.tie.id)}
                    className="w-full h-8 px-3 flex items-center gap-2 text-left text-amber-400 hover:bg-amber-500/15 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                  >
                    <Unlink2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Untie entire bundle</span>
                  </button>
                  {!editable && (
                    <div className="px-3 py-1.5 border-t border-[var(--wf-border)] text-[10px] text-[var(--wf-text-muted)]">
                      Press Stop to edit ties
                    </div>
                  )}
                </>
              );
            })()
          )}
        </div>
      )}
    </div>
  );
}
