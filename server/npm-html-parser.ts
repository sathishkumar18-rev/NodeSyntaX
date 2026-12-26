import type { NodeDefinition, NodeFieldDef } from '../src/types/flow.ts';
import { sanitizeHtmlText } from './red-utils.ts';

export interface ParsedNpmNodeMeta {
  def: NodeDefinition;
  isConfig: boolean;
  configRefs: Array<{ propKey: string; configType: string }>;
}

/**
 * Find the matching closing delimiter (`}`, `)`, `]`) starting at `openIdx`,
 * safely skipping JS string literals, template literals, and line/block comments.
 */
function findMatchingDelimiter(
  src: string,
  openIdx: number,
  openChar: string,
  closeChar: string,
): number {
  let depth = 0;
  const len = src.length;
  for (let i = openIdx; i < len; i++) {
    const ch = src[i];
    const next = src[i + 1];

    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && src[i] !== '\n') i++;
      continue;
    }
    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i++;
      continue;
    }
    // String / template literals
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i++;
      while (i < len) {
        if (src[i] === '\\') {
          i += 2;
          continue;
        }
        if (src[i] === quote) break;
        i++;
      }
      continue;
    }

    if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Split a JS object literal body (without outer braces) into top-level key/value entries.
 */
function extractObjectEntries(body: string): Array<{ key: string; rawValue: string }> {
  const entries: Array<{ key: string; rawValue: string }> = [];
  const len = body.length;
  let i = 0;

  const skipWsAndComments = () => {
    while (i < len) {
      const ch = body[i];
      const next = body[i + 1];
      if (/\s|,/.test(ch)) {
        i++;
      } else if (ch === '/' && next === '/') {
        i += 2;
        while (i < len && body[i] !== '\n') i++;
      } else if (ch === '/' && next === '*') {
        i += 2;
        while (i < len && !(body[i] === '*' && body[i + 1] === '/')) i++;
        i += 2;
      } else {
        break;
      }
    }
  };

  while (i < len) {
    skipWsAndComments();
    if (i >= len) break;

    // Parse key (identifier, single-quoted, or double-quoted)
    let key = '';
    if (body[i] === "'" || body[i] === '"') {
      const q = body[i++];
      while (i < len && body[i] !== q) {
        if (body[i] === '\\') i++;
        key += body[i++];
      }
      i++; // closing quote
    } else {
      while (i < len && /[a-zA-Z0-9_$]/.test(body[i])) {
        key += body[i++];
      }
    }

    if (!key) {
      i++;
      continue;
    }

    // Advance past whitespace to ':'
    while (i < len && /\s/.test(body[i])) i++;
    if (body[i] !== ':') {
      // Shorthand method or malformed token — skip to next top-level comma
      while (i < len && body[i] !== ',') {
        if (body[i] === '{') {
          const end = findMatchingDelimiter(body, i, '{', '}');
          i = end >= 0 ? end + 1 : len;
        } else if (body[i] === '(') {
          const end = findMatchingDelimiter(body, i, '(', ')');
          i = end >= 0 ? end + 1 : len;
        } else {
          i++;
        }
      }
      continue;
    }
    i++; // skip ':'
    while (i < len && /\s/.test(body[i])) i++;

    const valStart = i;
    let brace = 0;
    let paren = 0;
    let bracket = 0;

    while (i < len) {
      const ch = body[i];
      const next = body[i + 1];

      if (ch === '/' && next === '/') {
        i += 2;
        while (i < len && body[i] !== '\n') i++;
        continue;
      }
      if (ch === '/' && next === '*') {
        i += 2;
        while (i < len && !(body[i] === '*' && body[i + 1] === '/')) i++;
        i += 2;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') {
        const q = ch;
        i++;
        while (i < len) {
          if (body[i] === '\\') {
            i += 2;
            continue;
          }
          if (body[i] === q) break;
          i++;
        }
        i++;
        continue;
      }

      if (ch === '{') brace++;
      else if (ch === '}') brace = Math.max(0, brace - 1);
      else if (ch === '(') paren++;
      else if (ch === ')') paren = Math.max(0, paren - 1);
      else if (ch === '[') bracket++;
      else if (ch === ']') bracket = Math.max(0, bracket - 1);
      else if (ch === ',' && brace === 0 && paren === 0 && bracket === 0) {
        break;
      }
      i++;
    }

    entries.push({ key, rawValue: body.slice(valStart, i).trim() });
    if (body[i] === ',') i++;
  }

  return entries;
}

function unquoteString(raw: string): string | undefined {
  const s = raw.trim();
  if (s.length >= 2 && ((s[0] === "'" && s[s.length - 1] === "'") || (s[0] === '"' && s[s.length - 1] === '"'))) {
    return s
      .slice(1, -1)
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t')
      .replace(/\\'/g, "'")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
  return undefined;
}

function parseSimpleLiteral(raw: string): { value: unknown; fieldType: NodeFieldDef['type'] } {
  const s = raw.trim();
  if (s === 'true' || s === 'false') {
    return { value: s === 'true', fieldType: 'boolean' };
  }
  if (s === 'null' || s === 'undefined') {
    return { value: '', fieldType: 'text' };
  }
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    return { value: Number(s), fieldType: 'number' };
  }
  const str = unquoteString(s);
  if (str !== undefined) {
    return { value: str, fieldType: 'text' };
  }
  if (s.startsWith('[') || s.startsWith('{')) {
    try {
      const normalized = s.replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":').replace(/'/g, '"');
      return { value: JSON.parse(normalized), fieldType: 'json' };
    } catch {
      return { value: s, fieldType: 'json' };
    }
  }
  return { value: '', fieldType: 'text' };
}

function parseStringArray(raw: string): string[] | undefined {
  const s = raw.trim();
  if (!s.startsWith('[') || !s.endsWith(']')) return undefined;
  const inner = s.slice(1, -1);
  const out: string[] = [];
  const re = /'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(inner)) !== null) {
    out.push(m[1] ?? m[2] ?? '');
  }
  return out.length > 0 ? out : undefined;
}

function humanizePropKey(key: string): string {
  return key
    .replace(/[-_]/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}

function getAttr(tag: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = re.exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3]) : undefined;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

interface TemplateFieldMeta {
  key: string;
  label?: string;
  type?: NodeFieldDef['type'];
  placeholder?: string;
  options?: Array<{ value: string; label: string }>;
  rows?: number;
}

function parseTemplateHtml(templateHtml: string): Map<string, TemplateFieldMeta> {
  const map = new Map<string, TemplateFieldMeta>();
  const ensure = (key: string): TemplateFieldMeta => {
    let existing = map.get(key);
    if (!existing) {
      existing = { key };
      map.set(key, existing);
    }
    return existing;
  };

  // 1. Labels: <label for="node-input-foo">...Label...</label>
  const labelRe = /<label\b([^>]*)>([\s\S]*?)<\/label>/gi;
  let lm: RegExpExecArray | null;
  while ((lm = labelRe.exec(templateHtml)) !== null) {
    const forAttr = getAttr(lm[1], 'for') || '';
    const km = /^node-(?:config-)?input-(.+)$/.exec(forAttr.trim());
    if (!km) continue;
    const key = km[1].trim();
    const cleaned = decodeEntities(sanitizeHtmlText(lm[2]).replace(/\s+/g, ' ').trim());
    if (cleaned) ensure(key).label = cleaned;
  }

  // 2. Inputs: <input id="node-input-foo" type="..." placeholder="...">
  const inputRe = /<input\b[^>]*>/gi;
  let im: RegExpExecArray | null;
  while ((im = inputRe.exec(templateHtml)) !== null) {
    const tag = im[0];
    const idAttr = getAttr(tag, 'id') || '';
    const km = /^node-(?:config-)?input-(.+)$/.exec(idAttr.trim());
    if (!km) continue;
    const key = km[1].trim();
    const htmlType = (getAttr(tag, 'type') || 'text').toLowerCase();
    if (htmlType === 'hidden' || htmlType === 'submit' || htmlType === 'button') continue;
    const meta = ensure(key);
    const placeholder = getAttr(tag, 'placeholder');
    if (placeholder) meta.placeholder = decodeEntities(placeholder);
    if (htmlType === 'checkbox') meta.type = 'boolean';
    else if (htmlType === 'number' || htmlType === 'range') meta.type = 'number';
    else if (htmlType === 'password') meta.type = 'password';
    else if (htmlType === 'color') meta.type = 'color';
    else if (!meta.type) meta.type = 'text';
  }

  // 3. Selects: <select id="node-input-foo"><option value="a">A</option></select>
  const selectRe = /<select\b([^>]*)>([\s\S]*?)<\/select>/gi;
  let sm: RegExpExecArray | null;
  while ((sm = selectRe.exec(templateHtml)) !== null) {
    const idAttr = getAttr(sm[1], 'id') || '';
    const km = /^node-(?:config-)?input-(.+)$/.exec(idAttr.trim());
    if (!km) continue;
    const key = km[1].trim();
    const options: Array<{ value: string; label: string }> = [];
    const optRe = /<option\b([^>]*)>([\s\S]*?)<\/option>/gi;
    let om: RegExpExecArray | null;
    while ((om = optRe.exec(sm[2])) !== null) {
      const optLabel = decodeEntities(sanitizeHtmlText(om[2]).replace(/\s+/g, ' ').trim());
      const optValAttr = getAttr(om[1], 'value');
      const optVal = optValAttr !== undefined ? decodeEntities(optValAttr) : optLabel;
      options.push({ value: optVal, label: optLabel || optVal });
    }
    const meta = ensure(key);
    meta.type = 'select';
    if (options.length > 0) meta.options = options;
  }

  // 4. Textareas: <textarea id="node-input-foo" rows="4" placeholder="..."></textarea>
  const taRe = /<textarea\b([^>]*)>[\s\S]*?<\/textarea>/gi;
  let tm: RegExpExecArray | null;
  while ((tm = taRe.exec(templateHtml)) !== null) {
    const idAttr = getAttr(tm[1], 'id') || '';
    const km = /^node-(?:config-)?input-(.+)$/.exec(idAttr.trim());
    if (!km) continue;
    const key = km[1].trim();
    const meta = ensure(key);
    meta.type = 'textarea';
    const rows = Number(getAttr(tm[1], 'rows'));
    if (Number.isFinite(rows) && rows > 0) meta.rows = Math.min(20, Math.max(2, rows));
    const placeholder = getAttr(tm[1], 'placeholder');
    if (placeholder) meta.placeholder = decodeEntities(placeholder);
  }

  return map;
}

function extractScriptBlocks(html: string, attrName: 'data-template-name' | 'data-help-name'): Map<string, string> {
  const result = new Map<string, string>();
  const re = new RegExp(`<script\\b([^>]*\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')[^>]*)>([\\s\\S]*?)<\\/script>`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const name = (m[2] ?? m[3] ?? '').trim();
    if (!name) continue;
    const prev = result.get(name);
    result.set(name, prev ? `${prev}\n${m[4]}` : m[4]);
  }
  return result;
}

/**
 * Parse all Node-RED node definitions (including config nodes, defaults, inputs/outputs,
 * template labels/dropdowns/types, and help text) from a package `.html` file.
 */
export function parseNodeRedHtmlFile(htmlContent: string, pkgName: string): ParsedNpmNodeMeta[] {
  const results: ParsedNpmNodeMeta[] = [];
  const templates = extractScriptBlocks(htmlContent, 'data-template-name');
  const helps = extractScriptBlocks(htmlContent, 'data-help-name');

  // Scan every RED.nodes.registerType('type', { ... }) call using balanced braces
  const regStartRe = /RED\.nodes\.registerType\s*\(\s*(['"])([^'"]+)\1\s*,\s*\{/g;
  let match: RegExpExecArray | null;

  while ((match = regStartRe.exec(htmlContent)) !== null) {
    const type = match[2].trim();
    const braceStart = match.index + match[0].length - 1;
    const braceEnd = findMatchingDelimiter(htmlContent, braceStart, '{', '}');
    if (braceEnd < 0) continue;

    const objBody = htmlContent.slice(braceStart + 1, braceEnd);
    const entries = extractObjectEntries(objBody);
    const entryMap = new Map(entries.map((e) => [e.key, e.rawValue]));

    const strVal = (k: string): string | undefined => {
      const raw = entryMap.get(k);
      return raw ? unquoteString(raw) : undefined;
    };
    const numVal = (k: string): number | undefined => {
      const raw = entryMap.get(k);
      if (!raw) return undefined;
      const unq = unquoteString(raw);
      const n = Number(unq ?? raw);
      return Number.isFinite(n) ? Math.max(0, Math.round(n)) : undefined;
    };

    const rawCategory = strVal('category');
    const isConfig = rawCategory === 'config';
    const category =
      rawCategory && rawCategory !== 'config'
        ? rawCategory
        : pkgName.replace(/^node-red-(contrib-|node-)?/, '') || 'community';
    const color = strVal('color') || '#D4E4ED';
    const paletteLabel = strVal('paletteLabel') || type;
    const align = strVal('align') === 'right' ? 'right' : 'left';
    const inputs = isConfig ? 0 : (numVal('inputs') ?? 1);
    const outputs = isConfig ? 0 : (numVal('outputs') ?? 1);
    const inputLabelsRaw = entryMap.get('inputLabels');
    const outputLabelsRaw = entryMap.get('outputLabels');
    const inputLabels = inputLabelsRaw ? parseStringArray(inputLabelsRaw) : undefined;
    const outputLabels = outputLabelsRaw ? parseStringArray(outputLabelsRaw) : undefined;

    // Parse template HTML controls (labels, dropdown options, input types, placeholders)
    const templateHtml = templates.get(type) || '';
    const templateFields = templateHtml ? parseTemplateHtml(templateHtml) : new Map<string, TemplateFieldMeta>();

    const defaultProps: Record<string, unknown> = { name: '' };
    const fields: NodeFieldDef[] = [];
    const seenKeys = new Set<string>();
    const configRefs: Array<{ propKey: string; configType: string }> = [];

    // Always include Name field first (unless config node explicitly lacks it — still helpful!)
    const nameMeta = templateFields.get('name');
    fields.push({
      key: 'name',
      label: nameMeta?.label || 'Name',
      type: 'text',
      placeholder: nameMeta?.placeholder || 'Optional label',
    });
    seenKeys.add('name');

    // Parse defaults: { prop: { value, required, type, validate }, ... }
    const defaultsRaw = entryMap.get('defaults');
    if (defaultsRaw && defaultsRaw.trim().startsWith('{')) {
      const dStart = defaultsRaw.indexOf('{');
      const dEnd = findMatchingDelimiter(defaultsRaw, dStart, '{', '}');
      if (dEnd > dStart) {
        const defaultEntries = extractObjectEntries(defaultsRaw.slice(dStart + 1, dEnd));
        for (const de of defaultEntries) {
          const propKey = de.key;
          if (!propKey || propKey === 'name') continue;
          seenKeys.add(propKey);

          let propValue: unknown = '';
          let inferredType: NodeFieldDef['type'] = 'text';
          let required = false;
          let configType: string | undefined;

          const trimmedProp = de.rawValue.trim();
          if (trimmedProp.startsWith('{')) {
            const pStart = trimmedProp.indexOf('{');
            const pEnd = findMatchingDelimiter(trimmedProp, pStart, '{', '}');
            const propBody = pEnd > pStart ? trimmedProp.slice(pStart + 1, pEnd) : '';
            const propAttrs = new Map(extractObjectEntries(propBody).map((a) => [a.key, a.rawValue]));
            const valRaw = propAttrs.get('value');
            if (valRaw !== undefined) {
              const parsed = parseSimpleLiteral(valRaw);
              propValue = parsed.value;
              inferredType = parsed.fieldType;
            }
            const reqRaw = propAttrs.get('required');
            if (reqRaw && reqRaw.trim() === 'true') required = true;
            const typeRaw = propAttrs.get('type');
            const typeStr = typeRaw ? unquoteString(typeRaw) : undefined;
            if (typeStr) {
              configType = typeStr;
              configRefs.push({ propKey, configType: typeStr });
            }
          } else {
            const parsed = parseSimpleLiteral(trimmedProp);
            propValue = parsed.value;
            inferredType = parsed.fieldType;
          }

          defaultProps[propKey] = propValue;

          const tpl = templateFields.get(propKey);
          const finalType: NodeFieldDef['type'] =
            tpl?.type || (configType ? 'text' : inferredType);

          fields.push({
            key: propKey,
            label: tpl?.label || humanizePropKey(propKey),
            type: finalType,
            default: propValue,
            placeholder:
              tpl?.placeholder || (configType ? `${configType} configuration` : undefined),
            options: tpl?.options,
            rows: tpl?.rows,
            required: required || undefined,
            configType,
          });
        }
      }
    }

    // Also include any fields found in <script data-template-name="..."> that weren't in defaults
    for (const [propKey, tpl] of templateFields.entries()) {
      if (seenKeys.has(propKey)) continue;
      seenKeys.add(propKey);
      const fallbackDefault =
        tpl.type === 'boolean' ? false : tpl.type === 'number' ? '' : '';
      defaultProps[propKey] = fallbackDefault;
      fields.push({
        key: propKey,
        label: tpl.label || humanizePropKey(propKey),
        type: tpl.type || 'text',
        default: fallbackDefault,
        placeholder: tpl.placeholder,
        options: tpl.options,
        rows: tpl.rows,
      });
    }

    // Help text
    const rawHelp = helps.get(type);
    const helpText = rawHelp
      ? sanitizeHtmlText(rawHelp).slice(0, 2400)
      : `Loaded from npm package "${pkgName}".`;

    // Advance regex past the matched object body so nested registerType-like text inside strings doesn't duplicate
    regStartRe.lastIndex = Math.max(regStartRe.lastIndex, braceEnd + 1);

    results.push({
      isConfig,
      configRefs,
      def: {
        type,
        category,
        color,
        textColor: '#111827',
        icon: 'package',
        inputs,
        outputs,
        inputLabels,
        outputLabels,
        align,
        paletteLabel,
        labelField: 'name',
        defaultProps,
        fields,
        help: helpText,
        source: 'npm',
        packageName: pkgName,
      },
    });
  }

  return results;
}

/**
 * Fallback heuristic: if a package has no matching `.html` metadata for a node,
 * scan its JS file for `config.<prop>` accesses so the editor isn't blank.
 */
export function inferFieldsFromJs(jsContent: string): NodeFieldDef[] {
  const skip = new Set([
    'id',
    'type',
    'z',
    'g',
    'x',
    'y',
    'wires',
    'name',
    '_msgid',
    'info',
    'd',
    'l',
  ]);
  const found = new Set<string>();
  const re = /\bconfig\.([a-zA-Z_][a-zA-Z0-9_]*)\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(jsContent)) !== null) {
    const key = m[1];
    if (!skip.has(key)) found.add(key);
  }
  const fields: NodeFieldDef[] = [{ key: 'name', label: 'Name', type: 'text' }];
  for (const key of found) {
    fields.push({
      key,
      label: humanizePropKey(key),
      type: /port|timeout|interval|delay|count|limit|max|min|baud|unit/i.test(key)
        ? 'number'
        : /pass|secret|token|apikey/i.test(key)
        ? 'password'
        : /enable|active|retain|tls|ssl|debug|once/i.test(key)
        ? 'boolean'
        : 'text',
    });
  }
  return fields;
}
