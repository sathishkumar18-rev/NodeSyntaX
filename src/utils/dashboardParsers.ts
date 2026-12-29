import type { DashboardFormFieldItem, DashboardOptionItem } from '../types/flow';

/**
 * Parses option lines formatted as:
 *   Label:value
 *   or just: value
 */
export function parseDashboardOptions(raw: unknown): DashboardOptionItem[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (typeof item === 'string' || typeof item === 'number') {
          const v = String(item).trim();
          return v ? { label: v, value: v } : null;
        }
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          const val = String(obj.value ?? obj.label ?? '').trim();
          const lbl = String(obj.label ?? val).trim();
          return val ? { label: lbl, value: val } : null;
        }
        return null;
      })
      .filter((x): x is DashboardOptionItem => x !== null);
  }
  const text = String(raw ?? '').trim();
  if (!text) return [];
  return text
    .split(/\r?\n|,/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const label = line.slice(0, idx).trim();
        const value = line.slice(idx + 1).trim();
        return { label: label || value, value: value || label };
      }
      return { label: line, value: line };
    });
}

const ALLOWED_FORM_TYPES = new Set([
  'text',
  'number',
  'password',
  'email',
  'checkbox',
  'select',
  'textarea',
  'date',
  'time',
]);

/**
 * Parses form field definitions from either an array or newline-separated lines:
 *   Label | name | type | required(true/false) | options(a/b/c)
 * Example:
 *   Setpoint | setpoint | number | true
 *   Mode | mode | select | false | AUTO/MANUAL/OFF
 */
export function parseDashboardFormFields(raw: unknown): DashboardFormFieldItem[] {
  if (Array.isArray(raw)) {
    return raw
      .filter((item) => item && typeof item === 'object')
      .map((item) => {
        const o = item as Record<string, unknown>;
        const label = String(o.label ?? o.name ?? 'Field').trim();
        const name = String(o.name ?? label.toLowerCase().replace(/[^a-z0-9_]+/g, '_')).trim();
        const t = String(o.type ?? 'text').toLowerCase();
        const type = (ALLOWED_FORM_TYPES.has(t) ? t : 'text') as DashboardFormFieldItem['type'];
        const options = Array.isArray(o.options)
          ? o.options.map((v) => String(v).trim()).filter(Boolean)
          : typeof o.options === 'string' && o.options.trim()
          ? o.options.split('/').map((v) => v.trim()).filter(Boolean)
          : undefined;
        return {
          name,
          label,
          type,
          required: Boolean(o.required),
          placeholder: o.placeholder ? String(o.placeholder) : undefined,
          options,
          defaultValue: o.defaultValue !== undefined ? String(o.defaultValue) : undefined,
        };
      });
  }

  const text = String(raw ?? '').trim();
  if (!text) return [];
  // Allow JSON array string directly
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parseDashboardFormFields(parsed);
    } catch {
      // Fall back to line-based format
    }
  }

  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const parts = line.split('|').map((p) => p.trim());
      const label = parts[0] || 'Field';
      const rawName = parts[1] || label.toLowerCase().replace(/[^a-z0-9_]+/g, '_');
      const rawType = (parts[2] || 'text').toLowerCase();
      const type = (ALLOWED_FORM_TYPES.has(rawType) ? rawType : 'text') as DashboardFormFieldItem['type'];
      const required = parts[3] ? ['true', 'yes', '1', 'req', 'required'].includes(parts[3].toLowerCase()) : false;
      const options =
        type === 'select' && parts[4]
          ? parts[4].split('/').map((v) => v.trim()).filter(Boolean)
          : undefined;
      return {
        label,
        name: rawName,
        type,
        required,
        options,
      };
    });
}

export function parseDashboardColumns(raw: unknown): string[] | undefined {
  if (Array.isArray(raw)) {
    const cols = raw.map((c) => String(c).trim()).filter(Boolean);
    return cols.length ? cols : undefined;
  }
  const text = String(raw ?? '').trim();
  if (!text) return undefined;
  const cols = text
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
  return cols.length ? cols : undefined;
}
