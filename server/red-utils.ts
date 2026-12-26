import crypto from 'node:crypto';
import net from 'node:net';

export function generateId(): string {
  return crypto.randomBytes(8).toString('hex');
}

export function cloneMessage<T>(msg: T): T {
  if (msg === null || msg === undefined || typeof msg !== 'object') {
    return msg;
  }
  const seen = new WeakMap<object, unknown>();
  const clone = (val: unknown): unknown => {
    if (val === null || val === undefined || typeof val !== 'object') {
      return val;
    }
    if (val instanceof Date) return new Date(val.getTime());
    if (val instanceof RegExp) return new RegExp(val.source, val.flags);
    if (Buffer.isBuffer(val)) return Buffer.from(val);
    if (seen.has(val as object)) return seen.get(val as object);
    if (Array.isArray(val)) {
      const arr: unknown[] = [];
      seen.set(val, arr);
      for (const item of val) arr.push(clone(item));
      return arr;
    }
    const obj: Record<string, unknown> = {};
    seen.set(val as object, obj);
    for (const key of Object.keys(val as Record<string, unknown>)) {
      // Preserve req/res references for HTTP in/response flow correlation
      if (key === 'req' || key === 'res' || key === '_msgid_ref') {
        obj[key] = (val as Record<string, unknown>)[key];
      } else {
        obj[key] = clone((val as Record<string, unknown>)[key]);
      }
    }
    return obj;
  };
  return clone(msg) as T;
}

export function normalisePropertyExpression(str: string): Array<string | number> {
  const result: Array<string | number> = [];
  if (!str) return result;
  const regex = /[^.[\]]+|\[(?:'([^']*)'|"([^"]*)"|(\d+))\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(str)) !== null) {
    if (match[3] !== undefined) {
      result.push(Number(match[3]));
    } else if (match[1] !== undefined) {
      result.push(match[1]);
    } else if (match[2] !== undefined) {
      result.push(match[2]);
    } else {
      result.push(match[0]);
    }
  }
  return result;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export function getObjectProperty(obj: unknown, expr: string): unknown {
  if (!expr) return obj;
  const parts = normalisePropertyExpression(expr);
  let curr: unknown = obj;
  for (const part of parts) {
    if (curr === null || curr === undefined) return undefined;
    if (typeof part === 'string' && FORBIDDEN_KEYS.has(part)) return undefined;
    curr = (curr as Record<string | number, unknown>)[part];
  }
  return curr;
}

export function setObjectProperty(
  obj: Record<string, unknown>,
  expr: string,
  value: unknown,
  createMissing = true,
): boolean {
  const parts = normalisePropertyExpression(expr);
  if (parts.length === 0) return false;
  let curr: Record<string | number, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (typeof part === 'string' && FORBIDDEN_KEYS.has(part)) return false;
    if (curr[part] === undefined || curr[part] === null || typeof curr[part] !== 'object') {
      if (!createMissing) return false;
      curr[part] = typeof parts[i + 1] === 'number' ? [] : {};
    }
    curr = curr[part] as Record<string | number, unknown>;
  }
  const last = parts[parts.length - 1];
  if (typeof last === 'string' && FORBIDDEN_KEYS.has(last)) return false;
  curr[last] = value;
  return true;
}

export function deleteObjectProperty(obj: Record<string, unknown>, expr: string): boolean {
  const parts = normalisePropertyExpression(expr);
  if (parts.length === 0) return false;
  let curr: unknown = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (typeof part === 'string' && FORBIDDEN_KEYS.has(part)) return false;
    if (curr === null || curr === undefined || typeof curr !== 'object') return false;
    curr = (curr as Record<string | number, unknown>)[part];
  }
  const last = parts[parts.length - 1];
  if (typeof last === 'string' && FORBIDDEN_KEYS.has(last)) return false;
  if (curr && typeof curr === 'object') {
    if (Array.isArray(curr) && typeof last === 'number') {
      curr.splice(last, 1);
    } else {
      delete (curr as Record<string | number, unknown>)[last];
    }
    return true;
  }
  return false;
}

export function ensureString(o: unknown): string {
  if (Buffer.isBuffer(o)) return o.toString('utf8');
  if (typeof o === 'object' && o !== null) {
    try {
      return JSON.stringify(o);
    } catch {
      return String(o);
    }
  }
  return o === undefined || o === null ? '' : String(o);
}

export function ensureBuffer(o: unknown): Buffer {
  if (Buffer.isBuffer(o)) return o;
  if (typeof o === 'string') return Buffer.from(o, 'utf8');
  return Buffer.from(ensureString(o), 'utf8');
}

export function compareObjects(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

export function mqttTopicMatch(pattern: string, topic: string): boolean {
  if (!pattern || !topic) return false;
  if (pattern === '#') return true;
  const pParts = pattern.split('/');
  const tParts = topic.split('/');
  for (let i = 0; i < pParts.length; i++) {
    const p = pParts[i];
    if (p === '#') return true;
    if (i >= tParts.length) return false;
    if (p !== '+' && p !== tParts[i]) return false;
  }
  return pParts.length === tParts.length;
}

export function renderMustache(template: string, view: Record<string, unknown>): string {
  if (!template) return '';
  // Section blocks: {{#key}}...{{/key}}
  let out = template.replace(/\{\{#([\w.]+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, key: string, inner: string) => {
    const val = getObjectProperty(view, key);
    if (Array.isArray(val)) {
      return val
        .map((item) => {
          if (item && typeof item === 'object') {
            return renderMustache(inner, { ...view, ...(item as Record<string, unknown>) });
          }
          return inner.replace(/\{\{\.\}\}/g, String(item));
        })
        .join('');
    }
    if (val) {
      return typeof val === 'object'
        ? renderMustache(inner, { ...view, ...(val as Record<string, unknown>) })
        : renderMustache(inner, view);
    }
    return '';
  });
  // Triple braces (raw) and double braces
  out = out.replace(/\{\{\{([\w.]+)\}\}\}/g, (_, key: string) => {
    const val = getObjectProperty(view, key);
    return val === undefined || val === null ? '' : ensureString(val);
  });
  out = out.replace(/\{\{([\w.]+)\}\}/g, (_, key: string) => {
    const val = getObjectProperty(view, key);
    return val === undefined || val === null ? '' : ensureString(val);
  });
  return out;
}

export function parseCsvString(text: string, sep = ',', hasHeader = true, colTemplate = ''): unknown[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  if (rows.length === 0) return [];

  const coerce = (v: string): unknown => {
    if (v !== '' && !Number.isNaN(Number(v)) && /^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    if (v === 'true') return true;
    if (v === 'false') return false;
    return v;
  };

  let headers: string[] | null = null;
  let startIdx = 0;
  if (colTemplate.trim()) {
    headers = colTemplate.split(',').map((h) => h.trim()).filter(Boolean);
  } else if (hasHeader) {
    headers = rows[0];
    startIdx = 1;
  }

  if (headers && headers.length > 0) {
    return rows.slice(startIdx).map((r) => {
      const obj: Record<string, unknown> = {};
      headers!.forEach((h, idx) => {
        obj[h] = idx < r.length ? coerce(r[idx]) : '';
      });
      return obj;
    });
  }
  return rows.map((r) => r.map(coerce));
}

export function toCsvString(data: unknown[], sep = ',', includeHeader = false): string {
  if (!Array.isArray(data) || data.length === 0) return '';
  const escape = (v: unknown): string => {
    const s = v === null || v === undefined ? '' : String(v);
    if (s.includes(sep) || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  if (typeof data[0] === 'object' && data[0] !== null && !Array.isArray(data[0])) {
    const keys = Object.keys(data[0] as Record<string, unknown>);
    const lines = includeHeader ? [keys.map(escape).join(sep)] : [];
    for (const row of data) {
      const rec = row as Record<string, unknown>;
      lines.push(keys.map((k) => escape(rec[k])).join(sep));
    }
    return lines.join('\n');
  }
  return data.map((row) => (Array.isArray(row) ? row.map(escape).join(sep) : escape(row))).join('\n');
}

export function simpleXmlToObject(xml: string): Record<string, unknown> {
  const cleaned = xml.replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '').trim();
  const parseNode = (str: string): unknown => {
    const results: Record<string, unknown> = {};
    const tagRe = /<([a-zA-Z0-9_:-]+)([^>]*)>([\s\S]*?)<\/\1>|<([a-zA-Z0-9_:-]+)([^>]*)\/>/g;
    let found = false;
    let m: RegExpExecArray | null;
    while ((m = tagRe.exec(str)) !== null) {
      found = true;
      const tag = m[1] || m[4];
      const inner = m[3] || '';
      const child = parseNode(inner);
      if (results[tag] !== undefined) {
        if (!Array.isArray(results[tag])) results[tag] = [results[tag]];
        (results[tag] as unknown[]).push(child);
      } else {
        results[tag] = child;
      }
    }
    if (!found) {
      const t = str.trim();
      if (t !== '' && !Number.isNaN(Number(t)) && /^-?\d+(\.\d+)?$/.test(t)) return Number(t);
      if (t === 'true') return true;
      if (t === 'false') return false;
      return t;
    }
    return results;
  };
  const out = parseNode(cleaned);
  return typeof out === 'object' && out !== null ? (out as Record<string, unknown>) : { value: out };
}

export function objectToSimpleXml(obj: unknown, rootName = 'root'): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const build = (val: unknown, tag: string): string => {
    if (Array.isArray(val)) return val.map((item) => build(item, tag)).join('');
    if (val && typeof val === 'object') {
      const inner = Object.entries(val as Record<string, unknown>)
        .map(([k, v]) => build(v, k))
        .join('');
      return `<${tag}>${inner}</${tag}>`;
    }
    return `<${tag}>${esc(val === null || val === undefined ? '' : String(val))}</${tag}>`;
  };
  return build(obj, rootName);
}

function isPrivateIp(rawIp: string): boolean {
  const ip = rawIp.replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice('::ffff:'.length);
      if (net.isIPv4(mapped)) return isPrivateIp(mapped);
    }
    return (
      ip === '::1' ||
      ip === '::' ||
      ip.startsWith('fc') ||
      ip.startsWith('fd') ||
      ip.startsWith('fe80')
    );
  }
  return false;
}

function assertPublicHost(parsed: URL): void {
  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    isPrivateIp(host)
  ) {
    throw new Error('Connections to private, loopback, or metadata hosts are blocked');
  }
}

export function validateExternalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed');
  }
  assertPublicHost(parsed);
  return parsed;
}

export function validateMqttUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid MQTT broker URL: ${rawUrl}`);
  }
  const allowed = new Set(['mqtt:', 'mqtts:', 'ws:', 'wss:', 'tcp:']);
  if (!allowed.has(parsed.protocol)) {
    throw new Error('MQTT broker URL must use mqtt://, mqtts://, ws://, wss://, or tcp://');
  }
  assertPublicHost(parsed);
  return parsed;
}

export function validateWsUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid WebSocket URL: ${rawUrl}`);
  }
  if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
    throw new Error('WebSocket URL must use ws:// or wss://');
  }
  assertPublicHost(parsed);
  return parsed;
}

export function sanitizeHtmlText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
