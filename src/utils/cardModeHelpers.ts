import type { DebugMessage, FlowNode, NodeDefinition } from '../types/flow';

export const CARD_NODE_WIDTH = 224;
export const CARD_WIDE_WIDTH = 264;
export const CARD_HEADER_H = 30;
export const CARD_PORT_ROW_H = 22;

const HTTP_METHOD_COLORS: Record<string, string> = {
  GET: '#22c55e',
  POST: '#3b82f6',
  PUT: '#f59e0b',
  PATCH: '#a855f7',
  DELETE: '#ef4444',
};

export function getHttpMethodColor(method: string): string {
  return HTTP_METHOD_COLORS[method.toUpperCase()] || '#3b82f6';
}

export function isCardPreviewNode(type: string): boolean {
  return (
    type === 'debug' ||
    type === 'function' ||
    type === 'powershell' ||
    type === 'script' ||
    type === 'template'
  );
}

export function getCardOutputLabels(
  node: FlowNode,
  def: NodeDefinition | undefined,
  count: number,
): string[] {
  if (node.type === 'switch' && Array.isArray(node.rules)) {
    const rules = node.rules as Array<{ t: string; v?: unknown }>;
    return Array.from({ length: count }).map((_, i) => {
      const r = rules[i];
      if (!r) return `Out ${i + 1}`;
      if (r.t === 'else' || r.t === 'true' || r.t === 'false' || r.t === 'null' || r.t === 'nnull') {
        return r.t;
      }
      const opMap: Record<string, string> = {
        eq: '==',
        neq: '!=',
        lt: '<',
        lte: '<=',
        gt: '>',
        gte: '>=',
        cont: 'contains',
        regex: 'regex',
      };
      return `${opMap[r.t] || r.t} ${String(r.v ?? '')}`.trim();
    });
  }
  if (Array.isArray(node.outputLabels) && node.outputLabels.length > 0) {
    return Array.from({ length: count }).map((_, i) => node.outputLabels?.[i] || `Out ${i + 1}`);
  }
  if (Array.isArray(def?.outputLabels) && def.outputLabels.length > 0) {
    return Array.from({ length: count }).map((_, i) => def.outputLabels?.[i] || `Out ${i + 1}`);
  }
  return Array.from({ length: count }).map((_, i) => (count === 1 ? 'Output' : `Out ${i + 1}`));
}

export function getCardInputLabel(node: FlowNode, def: NodeDefinition | undefined): string {
  if (Array.isArray(node.inputLabels) && node.inputLabels[0]) return node.inputLabels[0];
  if (Array.isArray(def?.inputLabels) && def.inputLabels[0]) return def.inputLabels[0];
  return 'Input';
}

export function formatDebugCardPreview(msg?: DebugMessage): string {
  if (!msg) return '';
  if (typeof msg.payload === 'string') {
    const lines = msg.payload.split('\n').slice(0, 6).join('\n');
    return lines.length > 260 ? `${lines.slice(0, 260)}…` : lines;
  }
  try {
    const raw = JSON.stringify(msg.payload, null, 2);
    const lines = raw.split('\n').slice(0, 6).join('\n');
    return lines.length > 260 ? `${lines.slice(0, 260)}…` : lines;
  } catch {
    return String(msg.payload);
  }
}

export function getCardCodePreview(node: FlowNode): string {
  const raw = String(node.func || node.script || node.code || node.template || '');
  if (!raw.trim()) return '';
  const lines = raw.split('\n').slice(0, 5);
  return lines.join('\n');
}

export function getCardPreviewHeight(
  node: FlowNode,
  debugMsg?: DebugMessage,
): number {
  if (node.type === 'debug') {
    return debugMsg ? 82 : 0;
  }
  if (
    node.type === 'function' ||
    node.type === 'powershell' ||
    node.type === 'script' ||
    node.type === 'template'
  ) {
    return getCardCodePreview(node) ? 72 : 0;
  }
  if (node.type === 'http in' || node.type === 'http request' || node.type === 'rest api') {
    return 32;
  }
  if (node.type === 'inject' || node.type === 'ui_button') {
    return 36;
  }
  if (
    node.type === 'file' ||
    node.type === 'file in' ||
    node.type === 'excel in' ||
    node.type === 'excel out'
  ) {
    return 30;
  }
  return 0;
}
