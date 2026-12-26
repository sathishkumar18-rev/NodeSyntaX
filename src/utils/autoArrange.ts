import type { FlowNode, NodeDefinition } from '../types/flow';
import { getInlineParams } from './nodeColors';

const GRID_STEP = 20;
const NODE_W = 204;
const COL_GAP = 76;
const ROW_GAP = 40;

function snap(v: number): number {
  return Math.round(v / GRID_STEP) * GRID_STEP;
}

function estimateNodeHeight(
  node: FlowNode,
  def: NodeDefinition | undefined,
  showParams: boolean,
): number {
  if (node.type === 'junction') return 20;
  if (node.type === 'comment') return 64;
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
  const portAreaH = maxPorts * 22 + 4;
  const paramsCount = showParams ? getInlineParams(node, def).length : 0;
  const paramsH = paramsCount > 0 ? paramsCount * 25 + 12 : 0;
  return 26 + 22 + portAreaH + paramsH;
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
): Array<{ id: string; x: number; y: number }> {
  const targetSet = new Set(targetIds);
  const targets = allNodes.filter((n) => targetSet.has(n.id));
  if (targets.length === 0) return [];
  if (targets.length === 1) {
    return [{ id: targets[0].id, x: snap(targets[0].x || 160), y: snap(targets[0].y || 160) }];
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
    const colXStep = NODE_W + COL_GAP;
    const rowHeights: number[] = [];
    for (let i = 0; i < sorted.length; i++) {
      const r = Math.floor(i / cols);
      const h = estimateNodeHeight(sorted[i], paletteMap.get(sorted[i].type), showParams);
      rowHeights[r] = Math.max(rowHeights[r] || 0, h);
    }
    const rowY: number[] = [];
    let accY = 0;
    for (let r = 0; r < rowHeights.length; r++) {
      rowY[r] = accY + rowHeights[r] / 2;
      accY += rowHeights[r] + ROW_GAP;
    }
    positions = sorted.map((n, i) => ({
      id: n.id,
      x: (i % cols) * colXStep,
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

      const heights = colNodes.map((n) => estimateNodeHeight(n, paletteMap.get(n.type), showParams));
      const totalH =
        heights.reduce((s, h) => s + h, 0) + Math.max(0, colNodes.length - 1) * ROW_GAP;
      let cursorY = -totalH / 2;
      const x = cIdx * (NODE_W + COL_GAP);
      colNodes.forEach((n, idx) => {
        const cy = cursorY + heights[idx] / 2;
        assignedY.set(n.id, cy);
        positions.push({ id: n.id, x, y: cy });
        cursorY += heights[idx] + ROW_GAP;
      });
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
    x: snap(p.x + padShiftX),
    y: snap(p.y + padShiftY),
  }));
}
