import type { DebugMessage, FlowNode, NodeDefinition } from '../types/flow';
import {
  CARD_NODE_WIDTH,
  CARD_WIDE_WIDTH,
  getCardPreviewHeight,
  isCardPreviewNode,
} from './cardModeHelpers';
import { getInlineParams } from './nodeColors';

const GRID_STEP = 20;
const NODE_W = 204;
const COL_GAP = 76;
const ROW_GAP = 40;
const COMMENT_MIN_W = 200;
const COMMENT_MAX_W = 520;
const COMMENT_PAD_X = 16;
const COMMENT_PAD_Y = 12;
const COMMENT_LINE_HEIGHT = 16;

function snap(v: number): number {
  return Math.round(v / GRID_STEP) * GRID_STEP;
}

function getCommentDisplayText(node: FlowNode): string {
  if (typeof node.info === 'string' && node.info.trim().length > 0) return node.info;
  if (typeof node.name === 'string' && node.name.trim().length > 0) return node.name;
  return '';
}

function estimateCommentSize(node: FlowNode): { w: number; h: number } {
  const text = getCommentDisplayText(node);
  const rawLines = text.length > 0 ? text.split('\n') : ['Double-click to edit'];
  const longest = rawLines.reduce((max, l) => Math.max(max, l.length), 0);
  const w = Math.max(
    COMMENT_MIN_W,
    Math.min(COMMENT_MAX_W, Math.ceil(longest * 7.2 + COMMENT_PAD_X * 2 + 8)),
  );
  const charsPerLine = Math.max(18, Math.floor((w - COMMENT_PAD_X * 2 - 4) / 7.0));
  let totalLines = 0;
  for (const line of rawLines) {
    totalLines += Math.max(1, Math.ceil(line.length / charsPerLine));
  }
  const h = Math.max(38, totalLines * COMMENT_LINE_HEIGHT + COMMENT_PAD_Y * 2);
  return { w, h };
}

function estimateNodeWidth(
  node: FlowNode,
  showParams: boolean,
  compact: boolean,
  uiMode: 'nodered' | 'card',
): number {
  if (node.type === 'junction') return 20;
  if (node.type === 'comment') return compact && !showParams ? 200 : estimateCommentSize(node).w;
  if (uiMode === 'card') {
    return isCardPreviewNode(node.type) ? CARD_WIDE_WIDTH : CARD_NODE_WIDTH;
  }
  if (compact && !showParams) return 148;
  return NODE_W;
}

function estimateNodeHeight(
  node: FlowNode,
  def: NodeDefinition | undefined,
  showParams: boolean,
  compact = false,
  uiMode: 'nodered' | 'card' = 'nodered',
  debugMsg?: DebugMessage,
): number {
  if (node.type === 'junction') return 20;
  if (node.type === 'comment') {
    return compact && !showParams ? 44 : estimateCommentSize(node).h;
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
    const portAreaTop = 32;
    const portAreaH = maxPorts * 22 + 4;
    const previewH = getCardPreviewHeight(node, debugMsg);
    const paramsCount = showParams ? getInlineParams(node, def).length : 0;
    const paramsH = paramsCount > 0 ? paramsCount * 25 + 10 : 0;
    // Reserve room for status text shown beneath expanded/card nodes
    return portAreaTop + portAreaH + previewH + paramsH + 24;
  }

  if (!showParams && compact) {
    return maxPorts <= 1 ? 34 : maxPorts * 16 + 10;
  }
  const portAreaH = maxPorts * 22 + 4;
  const paramsCount = showParams ? getInlineParams(node, def).length : 0;
  const paramsH = paramsCount > 0 ? paramsCount * 25 + 12 : 0;
  const statusPad = showParams ? 22 : 0;
  return 26 + 22 + portAreaH + paramsH + statusPad;
}

export interface ArrangeOptions {
  compact?: boolean;
  uiMode?: 'nodered' | 'card';
  debugByNode?: Record<string, DebugMessage>;
}

/**
 * Computes neat layered coordinates for the specified target nodes while
 * preserving the original centroid so nodes remain in view on the canvas.
 */
export function arrangeNodesNeatly(
  allNodes: FlowNode[],
  targetIds: string[],
  paletteMap: Map<string, NodeDefinition>,
  showParams: boolean,
  options?: ArrangeOptions,
): Array<{ id: string; x: number; y: number }> {
  const compact = Boolean(options?.compact);
  const uiMode: 'nodered' | 'card' = options?.uiMode ?? 'nodered';
  const debugByNode = options?.debugByNode;
  const colGap = compact ? 32 : COL_GAP;
  const rowGap = compact ? 22 : ROW_GAP;
  const snapFn = (v: number) => (compact ? Math.round(v) : snap(v));

  const targetSet = new Set(targetIds);
  const targets = allNodes.filter((n) => targetSet.has(n.id));
  if (targets.length === 0) return [];
  if (targets.length === 1) {
    return [{ id: targets[0].id, x: snapFn(targets[0].x || 160), y: snapFn(targets[0].y || 160) }];
  }

  const byId = new Map(targets.map((n) => [n.id, n]));
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();

  for (const n of targets) {
    inDegree.set(n.id, 0);
    outgoing.set(n.id, []);
    incoming.set(n.id, []);
  }

  for (const src of targets) {
    if (!Array.isArray(src.wires)) continue;
    const seen = new Set<string>();
    for (const portArr of src.wires) {
      if (!Array.isArray(portArr)) continue;
      for (const dstId of portArr) {
        if (!byId.has(dstId) || dstId === src.id || seen.has(dstId)) continue;
        seen.add(dstId);
        outgoing.get(src.id)!.push(dstId);
        incoming.get(dstId)!.push(src.id);
        inDegree.set(dstId, (inDegree.get(dstId) || 0) + 1);
      }
    }
  }

  const hasAnyEdges = Array.from(outgoing.values()).some((arr) => arr.length > 0);

  // Original centroid so rearranged block stays centered where user expects it
  const origCenterX = targets.reduce((s, n) => s + (n.x || 160), 0) / targets.length;
  const origCenterY = targets.reduce((s, n) => s + (n.y || 160), 0) / targets.length;

  let positions: Array<{ id: string; x: number; y: number }>;

  if (!hasAnyEdges) {
    // Neat balanced grid when selected nodes have no internal wires
    const cols = Math.ceil(Math.sqrt(targets.length));
    const sorted = [...targets].sort((a, b) => (a.y || 0) - (b.y || 0) || (a.x || 0) - (b.x || 0));
    const colWidths: number[] = [];
    const rowHeights: number[] = [];
    for (let i = 0; i < sorted.length; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const w = estimateNodeWidth(sorted[i], showParams, compact, uiMode);
      const h = estimateNodeHeight(
        sorted[i],
        paletteMap.get(sorted[i].type),
        showParams,
        compact,
        uiMode,
        debugByNode?.[sorted[i].id],
      );
      colWidths[c] = Math.max(colWidths[c] || 0, w);
      rowHeights[r] = Math.max(rowHeights[r] || 0, h);
    }
    const uniformColW = compact ? Math.max(...colWidths, 148) : 0;
    const colX: number[] = [];
    let accX = 0;
    for (let c = 0; c < colWidths.length; c++) {
      colX[c] = accX;
      accX += (compact ? uniformColW : colWidths[c]) + colGap;
    }
    const uniformRowH = compact ? Math.max(...rowHeights, 34) : 0;
    const rowY: number[] = [];
    let accY = 0;
    for (let r = 0; r < rowHeights.length; r++) {
      const rh = compact ? uniformRowH : rowHeights[r];
      rowY[r] = accY + rh / 2;
      accY += rh + rowGap;
    }
    positions = sorted.map((n, i) => ({
      id: n.id,
      x: colX[i % cols],
      y: rowY[Math.floor(i / cols)],
    }));
  } else {
    // Longest-path DAG column assignment with cycle protection
    const layer = new Map<string, number>();
    const queue: string[] = [];
    for (const n of targets) {
      if ((inDegree.get(n.id) || 0) === 0) {
        layer.set(n.id, 0);
        queue.push(n.id);
      }
    }
    const remainingDeg = new Map(inDegree);
    let processed = 0;
    while (queue.length > 0) {
      queue.sort((a, b) => {
        const na = byId.get(a)!;
        const nb = byId.get(b)!;
        return (na.y || 0) - (nb.y || 0) || (na.x || 0) - (nb.x || 0);
      });
      const id = queue.shift()!;
      processed++;
      const curL = layer.get(id) || 0;
      for (const dstId of outgoing.get(id) || []) {
        layer.set(dstId, Math.max(layer.get(dstId) || 0, curL + 1));
        const nextDeg = (remainingDeg.get(dstId) || 1) - 1;
        remainingDeg.set(dstId, nextDeg);
        if (nextDeg === 0) queue.push(dstId);
      }
    }
    // Any nodes inside cycles get assigned sequentially after existing layers
    if (processed < targets.length) {
      let maxL = Math.max(0, ...Array.from(layer.values()));
      for (const n of targets) {
        if (!layer.has(n.id)) {
          const parentLayers = (incoming.get(n.id) || [])
            .map((pid) => layer.get(pid))
            .filter((v): v is number => v !== undefined);
          layer.set(n.id, parentLayers.length > 0 ? Math.max(...parentLayers) + 1 : maxL++);
        }
      }
    }

    const columns = new Map<number, FlowNode[]>();
    for (const n of targets) {
      const l = layer.get(n.id) || 0;
      if (!columns.has(l)) columns.set(l, []);
      columns.get(l)!.push(n);
    }

    const colKeys = Array.from(columns.keys()).sort((a, b) => a - b);
    const assignedY = new Map<string, number>();
    positions = [];

    // In compact mode, align all columns on a uniform equal vertical step so rows look balanced
    const uniformHeight = compact
      ? Math.max(
          ...targets.map((n) =>
            estimateNodeHeight(
              n,
              paletteMap.get(n.type),
              showParams,
              true,
              uiMode,
              debugByNode?.[n.id],
            ),
          ),
          34,
        )
      : 0;
    const uniformWidth = compact
      ? Math.max(...targets.map((n) => estimateNodeWidth(n, showParams, true, uiMode)), 148)
      : 0;

    let cursorX = 0;
    for (let cIdx = 0; cIdx < colKeys.length; cIdx++) {
      const colNodes = columns.get(colKeys[cIdx])!;
      colNodes.sort((a, b) => {
        const pa = (incoming.get(a.id) || [])
          .map((pid) => assignedY.get(pid))
          .filter((v): v is number => v !== undefined);
        const pb = (incoming.get(b.id) || [])
          .map((pid) => assignedY.get(pid))
          .filter((v): v is number => v !== undefined);
        const ay = pa.length > 0 ? pa.reduce((s, v) => s + v, 0) / pa.length : a.y || 0;
        const by = pb.length > 0 ? pb.reduce((s, v) => s + v, 0) / pb.length : b.y || 0;
        return ay - by || (a.y || 0) - (b.y || 0);
      });

      const colW = compact
        ? uniformWidth
        : Math.max(...colNodes.map((n) => estimateNodeWidth(n, showParams, false, uiMode)), NODE_W);
      const heights = colNodes.map((n) =>
        compact
          ? uniformHeight
          : estimateNodeHeight(
              n,
              paletteMap.get(n.type),
              showParams,
              false,
              uiMode,
              debugByNode?.[n.id],
            ),
      );
      const totalH =
        heights.reduce((s, h) => s + h, 0) + Math.max(0, colNodes.length - 1) * rowGap;
      let cursorY = -totalH / 2;
      colNodes.forEach((n, idx) => {
        const cy = cursorY + heights[idx] / 2;
        assignedY.set(n.id, cy);
        positions.push({ id: n.id, x: cursorX, y: cy });
        cursorY += heights[idx] + rowGap;
      });
      cursorX += colW + colGap;
    }
  }

  // Shift back to preserve original centroid and keep coordinates nicely positive
  const newCenterX = positions.reduce((s, p) => s + p.x, 0) / positions.length;
  const newCenterY = positions.reduce((s, p) => s + p.y, 0) / positions.length;
  const dx = origCenterX - newCenterX;
  const dy = origCenterY - newCenterY;

  let minX = Infinity;
  let minY = Infinity;
  const shifted = positions.map((p) => {
    const sx = p.x + dx;
    const sy = p.y + dy;
    minX = Math.min(minX, sx);
    minY = Math.min(minY, sy);
    return { id: p.id, x: sx, y: sy };
  });

  const padShiftX = minX < 140 ? 140 - minX : 0;
  const padShiftY = minY < 100 ? 100 - minY : 0;

  return shifted.map((p) => ({
    id: p.id,
    x: snapFn(p.x + padShiftX),
    y: snapFn(p.y + padShiftY),
  }));
}
