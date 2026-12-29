import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DashboardLayoutConfig, FlowNode } from '../src/types/flow.ts';
import { createDefaultFlows } from './default-flows.ts';

export const WORKSPACE_DIR = path.resolve(process.cwd(), 'NodeSyntaX');
export const FLOWS_FILE = path.join(WORKSPACE_DIR, 'flows.json');
export const CONTEXT_FILE = path.join(WORKSPACE_DIR, 'context.json');
export const DASHBOARD_LAYOUT_FILE = path.join(WORKSPACE_DIR, 'dashboard.json');
export const DATA_DIR = path.join(WORKSPACE_DIR, 'data');
export const MEDIA_DIR = path.join(DATA_DIR, 'media');
export const NODES_DIR = path.join(WORKSPACE_DIR, 'nodes');

export function ensureWorkspaceDirs(): void {
  fs.mkdirSync(WORKSPACE_DIR, { recursive: true });
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  fs.mkdirSync(NODES_DIR, { recursive: true });
  const nodesPkgPath = path.join(NODES_DIR, 'package.json');
  if (!fs.existsSync(nodesPkgPath)) {
    fs.writeFileSync(
      nodesPkgPath,
      JSON.stringify(
        {
          name: 'nodesyntax-installed-nodes',
          private: true,
          version: '1.0.0',
          description: 'Installed npm Node-RED node packages',
          dependencies: {},
        },
        null,
        2,
      ),
      'utf8',
    );
  }
  const sampleFile = path.join(DATA_DIR, 'sample.txt');
  if (!fs.existsSync(sampleFile)) {
    fs.writeFileSync(
      sampleFile,
      'sensor_id,location,threshold_c\ntemp-01,Server Room,28\ntemp-02,Greenhouse,32\n',
      'utf8',
    );
  }
}

export function resolveSafeDataPath(filename: string): string {
  const cleaned = (filename || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('\0')) {
    throw new Error('Invalid file path');
  }
  const resolved = path.resolve(DATA_DIR, cleaned);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Access denied: path must stay inside the workspace data folder');
  }
  return resolved;
}

/**
 * Resolves a file path for flow File and Excel nodes.
 * Accepts absolute paths (POSIX or Windows drive), ~/ home paths,
 * or relative paths (resolved against DATA_DIR).
 */
export function resolveNodeFilePath(rawPath: string): string {
  let cleaned = (rawPath || '').trim();
  // Strip matching surrounding quotes (e.g., Windows "Copy as path")
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (!cleaned || cleaned.includes('\0')) {
    throw new Error('File path is required (paste a PC path or set a variable like msg.filename)');
  }
  if (cleaned === '~') return os.homedir();
  if (cleaned.startsWith('~/') || cleaned.startsWith('~\\')) {
    return path.resolve(os.homedir(), cleaned.slice(2));
  }
  if (
    path.isAbsolute(cleaned) ||
    /^[A-Za-z]:[\\/]/.test(cleaned) ||
    cleaned.startsWith('\\\\')
  ) {
    return path.normalize(cleaned);
  }
  return path.resolve(DATA_DIR, cleaned);
}

export function listDataFiles(): Array<{ name: string; size: number; modified: string }> {
  ensureWorkspaceDirs();
  try {
    const entries = fs.readdirSync(DATA_DIR, { withFileTypes: true });
    return entries
      .filter((e) => e.isFile())
      .map((e) => {
        const full = path.join(DATA_DIR, e.name);
        const stat = fs.statSync(full);
        return {
          name: e.name,
          size: stat.size,
          modified: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export const MEDIA_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.pdf': 'application/pdf',
};

const EXT_BY_MIME: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/bmp': '.bmp',
  'image/svg+xml': '.svg',
  'image/x-icon': '.ico',
  'image/avif': '.avif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/ogg': '.ogv',
  'video/quicktime': '.mov',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'application/pdf': '.pdf',
};

export const MAX_MEDIA_BYTES = 25 * 1024 * 1024;

export function resolveSafeMediaPath(filename: string): string {
  const base = path.basename((filename || '').replace(/\\/g, '/'));
  if (!base || base === '.' || base === '..' || base.includes('\0') || /[/\\]/.test(base)) {
    throw new Error('Invalid media filename');
  }
  const resolved = path.resolve(MEDIA_DIR, base);
  if (!resolved.startsWith(MEDIA_DIR + path.sep)) {
    throw new Error('Access denied: invalid media path');
  }
  return resolved;
}

export function getMediaMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  return MEDIA_MIME_BY_EXT[ext] || 'application/octet-stream';
}

export function saveUploadedMedia(
  originalName: string,
  dataUrlOrBase64: string,
  mimeHint?: string,
): { name: string; url: string; mimeType: string; size: number } {
  ensureWorkspaceDirs();
  let rawBase64 = String(dataUrlOrBase64 || '').trim();
  let parsedMime = (mimeHint || '').trim().toLowerCase();

  const dataUrlMatch = /^data:([a-zA-Z0-9.+/-]+);base64,(.+)$/s.exec(rawBase64);
  if (dataUrlMatch) {
    parsedMime = dataUrlMatch[1].toLowerCase();
    rawBase64 = dataUrlMatch[2];
  }

  let ext = path.extname(originalName || '').toLowerCase();
  if (!MEDIA_MIME_BY_EXT[ext] && parsedMime && EXT_BY_MIME[parsedMime]) {
    ext = EXT_BY_MIME[parsedMime];
  }
  if (!ext || !MEDIA_MIME_BY_EXT[ext]) {
    throw new Error(
      'Unsupported media type. Allowed: png, jpg, gif, webp, svg, bmp, avif, mp4, webm, ogv, mov, mp3, wav, ogg, m4a, pdf.',
    );
  }

  const buffer = Buffer.from(rawBase64, 'base64');
  if (!buffer.length) {
    throw new Error('Uploaded file is empty');
  }
  if (buffer.length > MAX_MEDIA_BYTES) {
    throw new Error('Media file exceeds 25 MB limit');
  }

  const rawStem = path.basename(originalName || 'media', path.extname(originalName || ''));
  const safeStem = rawStem.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'media';
  const uniqueName = `${safeStem}_${Date.now()}_${Math.random().toString(16).slice(2, 6)}${ext}`;
  const destPath = resolveSafeMediaPath(uniqueName);
  fs.writeFileSync(destPath, buffer);
  const mimeType = MEDIA_MIME_BY_EXT[ext];
  return {
    name: uniqueName,
    url: `/api/media/${encodeURIComponent(uniqueName)}`,
    mimeType,
    size: buffer.length,
  };
}

export function listMediaFiles(): Array<{ name: string; url: string; mimeType: string; size: number; modified: string }> {
  ensureWorkspaceDirs();
  try {
    return fs
      .readdirSync(MEDIA_DIR, { withFileTypes: true })
      .filter((e) => e.isFile() && Boolean(MEDIA_MIME_BY_EXT[path.extname(e.name).toLowerCase()]))
      .map((e) => {
        const full = path.join(MEDIA_DIR, e.name);
        const stat = fs.statSync(full);
        return {
          name: e.name,
          url: `/api/media/${encodeURIComponent(e.name)}`,
          mimeType: getMediaMimeType(e.name),
          size: stat.size,
          modified: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.modified.localeCompare(a.modified));
  } catch {
    return [];
  }
}

export function loadFlowsFromDisk(): FlowNode[] {
  ensureWorkspaceDirs();
  if (!fs.existsSync(FLOWS_FILE)) {
    const defaults = createDefaultFlows();
    saveFlowsToDisk(defaults);
    return defaults;
  }
  try {
    const raw = fs.readFileSync(FLOWS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as FlowNode[];
    }
  } catch (err) {
    console.error('[NodeSyntaX] Failed to read flows.json, restoring defaults:', err);
  }
  const defaults = createDefaultFlows();
  saveFlowsToDisk(defaults);
  return defaults;
}

export function saveFlowsToDisk(flows: FlowNode[]): void {
  ensureWorkspaceDirs();
  const tmpPath = `${FLOWS_FILE}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(flows, null, 2), 'utf8');
  fs.renameSync(tmpPath, FLOWS_FILE);
}

export interface PersistedContext {
  global: Record<string, unknown>;
  flow: Record<string, Record<string, unknown>>;
}

export function loadContextFromDisk(): PersistedContext {
  ensureWorkspaceDirs();
  if (!fs.existsSync(CONTEXT_FILE)) {
    return { global: {}, flow: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(CONTEXT_FILE, 'utf8'));
    return {
      global: parsed && typeof parsed.global === 'object' ? parsed.global : {},
      flow: parsed && typeof parsed.flow === 'object' ? parsed.flow : {},
    };
  } catch {
    return { global: {}, flow: {} };
  }
}

export function saveContextToDisk(ctx: PersistedContext): void {
  ensureWorkspaceDirs();
  try {
    const tmpPath = `${CONTEXT_FILE}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(ctx, null, 2), 'utf8');
    fs.renameSync(tmpPath, CONTEXT_FILE);
  } catch (err) {
    console.error('[NodeSyntaX] Failed to persist context:', err);
  }
}

function clampCols(raw: unknown, fallback: 1 | 2 | 3 | 4 = 3): 1 | 2 | 3 | 4 {
  const n = Math.round(Number(raw));
  if (n === 1 || n === 2 || n === 3 || n === 4) return n;
  return fallback;
}

const ALLOWED_ELEMENT_TYPES = new Set([
  'gauge',
  'metric',
  'chart',
  'progress',
  'led',
  'text',
  'table',
  'notification',
  'button',
  'buttongroup',
  'switch',
  'slider',
  'numeric',
  'dropdown',
  'input',
  'form',
  'date',
  'color',
  'heading',
  'note',
  'divider',
  'image',
  'media',
  'template',
  'kpi',
  'donut',
  'map',
  'alerts',
  'ranked_bars',
  'posture_ring',
  'timeline',
]);

function sanitizeSafeMediaUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, 2_000_000);
  if (!trimmed) return undefined;
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  if (/^data:(image\/(png|jpeg|jpg|gif|webp|bmp|svg\+xml|x-icon|avif)|video\/(mp4|webm|ogg|quicktime)|audio\/(mpeg|wav|ogg|mp4)|application\/pdf);base64,/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

const ALLOWED_MEDIA_TYPES = new Set(['auto', 'image', 'gif', 'video', 'audio', 'svg', 'pdf']);
const ALLOWED_FIT_MODES = new Set(['contain', 'cover', 'fill']);

function finiteOrUndefined(raw: unknown): number | undefined {
  if (raw === '' || raw === null || raw === undefined) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

export function createEmptyDashboardLayout(): DashboardLayoutConfig {
  return {
    title: '',
    subtitle: '',
    maxWidth: 'wide',
    defaultColumns: 3,
    gap: 'normal',
    showTimestamps: true,
    showSidebar: false,
    groups: [],
    widgets: {},
    elements: [],
  };
}

export function sanitizeDashboardLayout(raw: unknown): DashboardLayoutConfig {
  if (!raw || typeof raw !== 'object') return createEmptyDashboardLayout();
  const obj = raw as Record<string, unknown>;
  const maxWidth =
    obj.maxWidth === 'standard' || obj.maxWidth === 'wide' || obj.maxWidth === 'full'
      ? obj.maxWidth
      : 'wide';
  const gap =
    obj.gap === 'tight' || obj.gap === 'normal' || obj.gap === 'loose' ? obj.gap : 'normal';

  const groups = Array.isArray(obj.groups)
    ? obj.groups
        .filter((g) => g && typeof g === 'object' && typeof (g as { id?: unknown }).id === 'string')
        .map((g, idx) => {
          const item = g as Record<string, unknown>;
          return {
            id: String(item.id).slice(0, 80),
            title: String(item.title ?? 'Group').slice(0, 120),
            order: Number.isFinite(Number(item.order)) ? Number(item.order) : idx,
            columns: clampCols(item.columns, clampCols(obj.defaultColumns, 3)),
            collapsed: Boolean(item.collapsed),
          };
        })
        .sort((a, b) => a.order - b.order)
    : [];

  const widgets: DashboardLayoutConfig['widgets'] = {};
  if (obj.widgets && typeof obj.widgets === 'object' && !Array.isArray(obj.widgets)) {
    for (const [k, v] of Object.entries(obj.widgets as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const w = v as Record<string, unknown>;
      const color =
        typeof w.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(w.accentColor.trim())
          ? w.accentColor.trim()
          : undefined;
      widgets[k.slice(0, 120)] = {
        nodeId: k.slice(0, 120),
        title: typeof w.title === 'string' ? w.title.slice(0, 120) : undefined,
        groupId: typeof w.groupId === 'string' ? w.groupId.slice(0, 80) : undefined,
        colSpan: clampCols(w.colSpan, 1),
        rowHeight:
          w.rowHeight === 'compact' || w.rowHeight === 'normal' || w.rowHeight === 'tall'
            ? w.rowHeight
            : 'normal',
        hidden: Boolean(w.hidden),
        deleted: Boolean(w.deleted),
        accentColor: color,
        order: Number.isFinite(Number(w.order)) ? Number(w.order) : 0,
        min: finiteOrUndefined(w.min),
        max: finiteOrUndefined(w.max),
        unit: typeof w.unit === 'string' && w.unit ? w.unit.slice(0, 60) : undefined,
        warnAt: finiteOrUndefined(w.warnAt),
        critAt: finiteOrUndefined(w.critAt),
        showStats: typeof w.showStats === 'boolean' ? w.showStats : undefined,
        buttonLabel:
          typeof w.buttonLabel === 'string' && w.buttonLabel
            ? w.buttonLabel.slice(0, 60)
            : undefined,
        onLabel:
          typeof w.onLabel === 'string' && w.onLabel ? w.onLabel.slice(0, 60) : undefined,
        offLabel:
          typeof w.offLabel === 'string' && w.offLabel ? w.offLabel.slice(0, 60) : undefined,
      };
    }
  }

  const elements: NonNullable<DashboardLayoutConfig['elements']> = [];
  if (Array.isArray(obj.elements)) {
    for (let idx = 0; idx < obj.elements.length; idx++) {
      const rawEl = obj.elements[idx];
      if (!rawEl || typeof rawEl !== 'object') continue;
      const e = rawEl as Record<string, unknown>;
      const id = typeof e.id === 'string' ? e.id.trim().slice(0, 120) : '';
      const type = typeof e.type === 'string' ? e.type : '';
      if (!id || !ALLOWED_ELEMENT_TYPES.has(type)) continue;

      const color =
        typeof e.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(e.accentColor.trim())
          ? e.accentColor.trim()
          : undefined;

      const rawBinding =
        e.binding && typeof e.binding === 'object'
          ? (e.binding as Record<string, unknown>)
          : undefined;
      const bSource =
        rawBinding?.source === 'global' ||
        rawBinding?.source === 'flow' ||
        rawBinding?.source === 'widget'
          ? rawBinding.source
          : 'none';

      const rawAction =
        e.action && typeof e.action === 'object'
          ? (e.action as Record<string, unknown>)
          : undefined;
      const aWriteTarget =
        rawAction?.writeTarget === 'global' || rawAction?.writeTarget === 'flow'
          ? rawAction.writeTarget
          : 'none';

      const rawProps =
        e.props && typeof e.props === 'object'
          ? (e.props as Record<string, unknown>)
          : undefined;

      elements.push({
        id,
        type: type as NonNullable<DashboardLayoutConfig['elements']>[number]['type'],
        title: typeof e.title === 'string' ? e.title.slice(0, 120) : '',
        groupId: typeof e.groupId === 'string' ? e.groupId.slice(0, 80) : groups[0]?.id || '',
        order: Number.isFinite(Number(e.order)) ? Number(e.order) : idx,
        colSpan: clampCols(e.colSpan, 1),
        rowHeight:
          e.rowHeight === 'compact' || e.rowHeight === 'normal' || e.rowHeight === 'tall'
            ? e.rowHeight
            : 'normal',
        accentColor: color,
        hidden: Boolean(e.hidden),
        binding: {
          source: bSource,
          key: typeof rawBinding?.key === 'string' ? rawBinding.key.slice(0, 160) : undefined,
          flowId: typeof rawBinding?.flowId === 'string' ? rawBinding.flowId.slice(0, 120) : undefined,
        },
        action: {
          writeTarget: aWriteTarget,
          writeKey:
            typeof rawAction?.writeKey === 'string' ? rawAction.writeKey.slice(0, 160) : undefined,
          writeFlowId:
            typeof rawAction?.writeFlowId === 'string'
              ? rawAction.writeFlowId.slice(0, 120)
              : undefined,
          triggerNodeId:
            typeof rawAction?.triggerNodeId === 'string'
              ? rawAction.triggerNodeId.slice(0, 120)
              : undefined,
          payload:
            typeof rawAction?.payload === 'string' ? rawAction.payload.slice(0, 1000) : undefined,
        },
        props: rawProps
          ? {
              unit: typeof rawProps.unit === 'string' ? rawProps.unit.slice(0, 24) : undefined,
              min: finiteOrUndefined(rawProps.min),
              max: finiteOrUndefined(rawProps.max),
              step: finiteOrUndefined(rawProps.step),
              decimals: finiteOrUndefined(rawProps.decimals),
              staticValue:
                typeof rawProps.staticValue === 'string'
                  ? rawProps.staticValue.slice(0, 500)
                  : undefined,
              content:
                typeof rawProps.content === 'string' ? rawProps.content.slice(0, 2000) : undefined,
              imageUrl: sanitizeSafeMediaUrl(rawProps.imageUrl),
              mediaUrl: sanitizeSafeMediaUrl(rawProps.mediaUrl),
              mediaType:
                typeof rawProps.mediaType === 'string' && ALLOWED_MEDIA_TYPES.has(rawProps.mediaType)
                  ? (rawProps.mediaType as 'auto' | 'image' | 'gif' | 'video' | 'audio' | 'svg' | 'pdf')
                  : undefined,
              fit:
                typeof rawProps.fit === 'string' && ALLOWED_FIT_MODES.has(rawProps.fit)
                  ? (rawProps.fit as 'contain' | 'cover' | 'fill')
                  : undefined,
              controls: rawProps.controls === undefined ? undefined : Boolean(rawProps.controls),
              autoplay: rawProps.autoplay === undefined ? undefined : Boolean(rawProps.autoplay),
              loop: rawProps.loop === undefined ? undefined : Boolean(rawProps.loop),
              muted: rawProps.muted === undefined ? undefined : Boolean(rawProps.muted),
              caption:
                typeof rawProps.caption === 'string' ? rawProps.caption.slice(0, 300) : undefined,
              onLabel:
                typeof rawProps.onLabel === 'string' ? rawProps.onLabel.slice(0, 40) : undefined,
              offLabel:
                typeof rawProps.offLabel === 'string' ? rawProps.offLabel.slice(0, 40) : undefined,
              buttonLabel:
                typeof rawProps.buttonLabel === 'string'
                  ? rawProps.buttonLabel.slice(0, 80)
                  : undefined,
              placeholder:
                typeof rawProps.placeholder === 'string'
                  ? rawProps.placeholder.slice(0, 120)
                  : undefined,
              inputType:
                rawProps.inputType === 'number' ||
                rawProps.inputType === 'password' ||
                rawProps.inputType === 'email' ||
                rawProps.inputType === 'date' ||
                rawProps.inputType === 'time'
                  ? rawProps.inputType
                  : 'text',
              templateCode:
                typeof rawProps.templateCode === 'string'
                  ? rawProps.templateCode.slice(0, 100000)
                  : undefined,
              height: finiteOrUndefined(rawProps.height),
              optionsText:
                typeof rawProps.optionsText === 'string'
                  ? rawProps.optionsText.slice(0, 10000)
                  : undefined,
              formFieldsText:
                typeof rawProps.formFieldsText === 'string'
                  ? rawProps.formFieldsText.slice(0, 20000)
                  : undefined,
              submitLabel:
                typeof rawProps.submitLabel === 'string'
                  ? rawProps.submitLabel.slice(0, 60)
                  : undefined,
              cancelLabel:
                typeof rawProps.cancelLabel === 'string'
                  ? rawProps.cancelLabel.slice(0, 60)
                  : undefined,
              pageSize: finiteOrUndefined(rawProps.pageSize),
              searchable: rawProps.searchable === undefined ? undefined : Boolean(rawProps.searchable),
              showExport: rawProps.showExport === undefined ? undefined : Boolean(rawProps.showExport),
              columnsText:
                typeof rawProps.columnsText === 'string'
                  ? rawProps.columnsText.slice(0, 2000)
                  : undefined,
              severity:
                rawProps.severity === 'info' ||
                rawProps.severity === 'success' ||
                rawProps.severity === 'warning' ||
                rawProps.severity === 'error'
                  ? rawProps.severity
                  : undefined,
              sampleDataText:
                typeof rawProps.sampleDataText === 'string'
                  ? rawProps.sampleDataText.slice(0, 50000)
                  : undefined,
              trend:
                typeof rawProps.trend === 'string' ? rawProps.trend.slice(0, 80) : undefined,
              trendDir:
                rawProps.trendDir === 'up' ||
                rawProps.trendDir === 'down' ||
                rawProps.trendDir === 'flat'
                  ? rawProps.trendDir
                  : undefined,
              subtitle:
                typeof rawProps.subtitle === 'string'
                  ? rawProps.subtitle.slice(0, 240)
                  : undefined,
              statusLabel:
                typeof rawProps.statusLabel === 'string'
                  ? rawProps.statusLabel.slice(0, 40)
                  : undefined,
            }
          : undefined,
      });
    }
  }

  return {
    title: typeof obj.title === 'string' ? obj.title.slice(0, 120) : '',
    subtitle: typeof obj.subtitle === 'string' ? obj.subtitle.slice(0, 240) : '',
    maxWidth,
    defaultColumns: clampCols(obj.defaultColumns, 3),
    gap,
    showTimestamps: obj.showTimestamps !== false,
    showSidebar: Boolean(obj.showSidebar),
    groups,
    widgets,
    elements,
  };
}

export function loadDashboardLayoutFromDisk(): DashboardLayoutConfig {
  ensureWorkspaceDirs();
  if (!fs.existsSync(DASHBOARD_LAYOUT_FILE)) return createEmptyDashboardLayout();
  try {
    const parsed = JSON.parse(fs.readFileSync(DASHBOARD_LAYOUT_FILE, 'utf8'));
    return sanitizeDashboardLayout(parsed);
  } catch {
    return createEmptyDashboardLayout();
  }
}

export function saveDashboardLayoutToDisk(layout: DashboardLayoutConfig): DashboardLayoutConfig {
  ensureWorkspaceDirs();
  const clean = sanitizeDashboardLayout(layout);
  const tmpPath = `${DASHBOARD_LAYOUT_FILE}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(clean, null, 2), 'utf8');
  fs.renameSync(tmpPath, DASHBOARD_LAYOUT_FILE);
  return clean;
}

