import type { FlowNode, NodeDefinition } from '../types/flow';

export interface NodeStyleTokens {
  headerBg: string;
  headerGradient: string;
  headerText: string;
}

const TYPE_COLORS: Record<string, { top: string; bottom: string; text?: string }> = {
  // Common
  inject: { top: '#3bc481', bottom: '#239e62', text: '#ffffff' },
  debug: { top: '#39a3ee', bottom: '#227fc6', text: '#ffffff' },
  comment: { top: '#9ea3ab', bottom: '#7d828a', text: '#111827' },
  complete: { top: '#43b892', bottom: '#2b9170', text: '#ffffff' },
  catch: { top: '#e08b31', bottom: '#bd6d1b', text: '#ffffff' },
  status: { top: '#46a8c8', bottom: '#2d82a0', text: '#ffffff' },
  'link in': { top: '#7f8794', bottom: '#606773', text: '#ffffff' },
  'link out': { top: '#7f8794', bottom: '#606773', text: '#ffffff' },
  'link call': { top: '#7f8794', bottom: '#606773', text: '#ffffff' },
  junction: { top: '#8c96a6', bottom: '#677180', text: '#ffffff' },

  // Function
  function: { top: '#d6992b', bottom: '#ad771a', text: '#ffffff' },
  powershell: { top: '#2563a8', bottom: '#2563a8', text: '#ffffff' },
  script: { top: '#4f5d95', bottom: '#4f5d95', text: '#ffffff' },
  switch: { top: '#e3712e', bottom: '#bf5319', text: '#ffffff' },
  change: { top: '#c48d29', bottom: '#9b6c19', text: '#ffffff' },
  range: { top: '#9a78e0', bottom: '#7653ba', text: '#ffffff' },
  template: { top: '#7ab33e', bottom: '#588a25', text: '#ffffff' },
  delay: { top: '#8d72e3', bottom: '#674dc0', text: '#ffffff' },
  trigger: { top: '#9872e0', bottom: '#714dbc', text: '#ffffff' },
  rbe: { top: '#42a38a', bottom: '#2b7d68', text: '#ffffff' },

  // Sequence
  split: { top: '#4aa0e6', bottom: '#2e79bd', text: '#ffffff' },
  join: { top: '#4aa0e6', bottom: '#2e79bd', text: '#ffffff' },
  sort: { top: '#4aa0e6', bottom: '#2e79bd', text: '#ffffff' },
  batch: { top: '#4aa0e6', bottom: '#2e79bd', text: '#ffffff' },

  // Parser
  json: { top: '#cbb743', bottom: '#a49228', text: '#111827' },
  csv: { top: '#cbb743', bottom: '#a49228', text: '#111827' },
  yaml: { top: '#cbb743', bottom: '#a49228', text: '#111827' },
  xml: { top: '#cbb743', bottom: '#a49228', text: '#111827' },

  // Network
  'http in': { top: '#3c9bc4', bottom: '#247499', text: '#ffffff' },
  'http response': { top: '#3c9bc4', bottom: '#247499', text: '#ffffff' },
  'http request': { top: '#2b9e8f', bottom: '#1d7569', text: '#ffffff' },
  'mqtt in': { top: '#9b6bc7', bottom: '#7548a1', text: '#ffffff' },
  'mqtt out': { top: '#9b6bc7', bottom: '#7548a1', text: '#ffffff' },
  'websocket in': { top: '#5496c9', bottom: '#37709e', text: '#ffffff' },
  'websocket out': { top: '#5496c9', bottom: '#37709e', text: '#ffffff' },

  // Industrial (flat solid colors)
  'tcp in': { top: '#3f76a8', bottom: '#3f76a8', text: '#ffffff' },
  'tcp out': { top: '#3f76a8', bottom: '#3f76a8', text: '#ffffff' },
  'udp in': { top: '#2c8299', bottom: '#2c8299', text: '#ffffff' },
  'udp out': { top: '#2c8299', bottom: '#2c8299', text: '#ffffff' },
  'modbus tcp': { top: '#c96f28', bottom: '#c96f28', text: '#ffffff' },
  'modbus rtu': { top: '#b85c24', bottom: '#b85c24', text: '#ffffff' },
  slmp: { top: '#c93c46', bottom: '#c93c46', text: '#ffffff' },
  'mc protocol': { top: '#b53459', bottom: '#b53459', text: '#ffffff' },
  fins: { top: '#1b65b8', bottom: '#1b65b8', text: '#ffffff' },
  s7: { top: '#0b8580', bottom: '#0b8580', text: '#ffffff' },
  'ethernet ip': { top: '#2c789c', bottom: '#2c789c', text: '#ffffff' },
  cip: { top: '#34648f', bottom: '#34648f', text: '#ffffff' },
  coap: { top: '#4f7f50', bottom: '#4f7f50', text: '#ffffff' },
  'rest api': { top: '#25877a', bottom: '#25877a', text: '#ffffff' },
  canbus: { top: '#6b6f32', bottom: '#6b6f32', text: '#ffffff' },
  canopen: { top: '#7c622b', bottom: '#7c622b', text: '#ffffff' },
  'opcua client': { top: '#6b4ba3', bottom: '#6b4ba3', text: '#ffffff' },
  'opcua server': { top: '#5a3f8c', bottom: '#5a3f8c', text: '#ffffff' },
  ethercat: { top: '#a34d39', bottom: '#a34d39', text: '#ffffff' },
  profinet: { top: '#2d7a64', bottom: '#2d7a64', text: '#ffffff' },
  profibus: { top: '#8f4f73', bottom: '#8f4f73', text: '#ffffff' },
  'modbus tcp server': { top: '#9e531b', bottom: '#9e531b', text: '#ffffff' },
  'modbus rtu server': { top: '#8f4318', bottom: '#8f4318', text: '#ffffff' },
  'slmp server': { top: '#9e2b33', bottom: '#9e2b33', text: '#ffffff' },
  'mc protocol server': { top: '#8e2545', bottom: '#8e2545', text: '#ffffff' },
  'fins server': { top: '#134d8f', bottom: '#134d8f', text: '#ffffff' },
  's7 server': { top: '#07635f', bottom: '#07635f', text: '#ffffff' },
  'ethernet ip server': { top: '#1e5b78', bottom: '#1e5b78', text: '#ffffff' },
  'cip server': { top: '#254b6e', bottom: '#254b6e', text: '#ffffff' },
  'coap server': { top: '#385e39', bottom: '#385e39', text: '#ffffff' },
  'canbus server': { top: '#4e5222', bottom: '#4e5222', text: '#ffffff' },
  'canopen server': { top: '#5b471d', bottom: '#5b471d', text: '#ffffff' },
  'profinet server': { top: '#1e5747', bottom: '#1e5747', text: '#ffffff' },
  'profibus server': { top: '#6b3855', bottom: '#6b3855', text: '#ffffff' },
  'ethercat server': { top: '#7d3828', bottom: '#7d3828', text: '#ffffff' },

  // Storage
  file: { top: '#b8854f', bottom: '#916333', text: '#ffffff' },
  'file in': { top: '#b8854f', bottom: '#916333', text: '#ffffff' },
  'excel in': { top: '#217346', bottom: '#217346', text: '#ffffff' },
  'excel out': { top: '#217346', bottom: '#217346', text: '#ffffff' },

  // Dashboard
  ui_gauge: { top: '#28aeb8', bottom: '#17828a', text: '#ffffff' },
  ui_chart: { top: '#28aeb8', bottom: '#17828a', text: '#ffffff' },
  ui_text: { top: '#28aeb8', bottom: '#17828a', text: '#ffffff' },
  ui_button: { top: '#2eb886', bottom: '#1c8c63', text: '#ffffff' },
  ui_switch: { top: '#28aeb8', bottom: '#17828a', text: '#ffffff' },
  ui_template: { top: '#28aeb8', bottom: '#17828a', text: '#ffffff' },
  ui_media: { top: '#28aeb8', bottom: '#17828a', text: '#ffffff' },
  ui_kpi: { top: '#2e8bc0', bottom: '#1f6a96', text: '#ffffff' },
  ui_donut: { top: '#4f7bd9', bottom: '#375eb5', text: '#ffffff' },
  ui_ring: { top: '#2eb886', bottom: '#1c8c63', text: '#ffffff' },
  ui_ranked_bars: { top: '#3c9bc4', bottom: '#247499', text: '#ffffff' },
  ui_alerts: { top: '#d96b43', bottom: '#b5502c', text: '#ffffff' },
  ui_timeline: { top: '#6d78d9', bottom: '#4e58b3', text: '#ffffff' },
  ui_map: { top: '#3588b8', bottom: '#22648c', text: '#ffffff' },
};

export function getNodeStyle(type: string, def?: NodeDefinition): NodeStyleTokens {
  const mapped = TYPE_COLORS[type];
  if (mapped) {
    return {
      headerBg: mapped.top,
      headerGradient: mapped.top,
      headerText: mapped.text || '#ffffff',
    };
  }
  const base = def?.color || '#5c7c99';
  return {
    headerBg: base,
    headerGradient: base,
    headerText: def?.textColor || '#111827',
  };
}

export interface InlineParamSpec {
  key: string;
  label: string;
  placeholder?: string;
  readOnly?: boolean;
  isPassword?: boolean;
  valueOverride?: string;
  ruleIndex?: number;
}

export function getNodeSubtitle(node: FlowNode, def?: NodeDefinition): string {
  switch (node.type) {
    case 'inject':
      return node.payloadType === 'date'
        ? 'timestamp'
        : node.payload !== undefined && String(node.payload).trim()
        ? String(node.payload)
        : node.topic
        ? String(node.topic)
        : 'manual';
    case 'debug':
      return node.targetType === 'full'
        ? 'complete msg'
        : String(node.complete === 'false' || !node.complete ? 'payload' : node.complete);
    case 'split':
      return `sep: ${String(node.splt ?? '\\n')}`;
    case 'join':
      return `${String(node.mode || 'auto')} · ${String(node.build || 'array')}`;
    case 'switch':
      return `prop: ${String(node.property || 'payload')}`;
    case 'function': {
      const firstLine = String(node.func || '').split('\n').find((l) => l.trim().length > 0) || 'return msg;';
      return firstLine.trim().slice(0, 34);
    }
    case 'powershell': {
      const firstLine = String(node.script || '').split('\n').find((l) => l.trim().length > 0) || 'PowerShell script';
      return firstLine.trim().slice(0, 34);
    }
    case 'script': {
      const lang = String(node.language || 'python').toUpperCase();
      const firstLine = String(node.code || '').split('\n').find((l) => l.trim().length > 0) || 'script';
      return `[${lang}] ${firstLine.trim().slice(0, 24)}`;
    }
    case 'http in': {
      const pathVal = String(node.url || '').trim();
      return `${String(node.method || 'get').toUpperCase()} ${pathVal ? `/http${pathVal.startsWith('/') ? pathVal : `/${pathVal}`}` : '(set path)'}`;
    }
    case 'http response':
      return `status: ${node.statusCode || '200'}`;
    case 'http request': {
      const urlVal = String(node.url || '').trim();
      return `${String(node.method || 'GET').toUpperCase()} ${urlVal ? urlVal.slice(0, 26) : '(msg.url)'}`;
    }
    case 'mqtt in':
    case 'mqtt out': {
      const broker = String(node.broker || '').trim();
      const topic = String(node.topic || '').trim();
      if (!broker || broker === 'local-broker') return 'set broker URL';
      return `${topic || 'msg.topic'} · ${broker.replace(/^[a-z]+:\/\//i, '').slice(0, 20)}`;
    }
    case 'websocket in':
    case 'websocket out': {
      const isServer = node.mode === 'server' || (!String(node.url || '').trim() && String(node.path || '').trim());
      if (isServer) {
        const p = String(node.path || '').trim();
        return p ? `server: ${p}` : 'set server path';
      }
      const u = String(node.url || '').trim();
      return u ? u.slice(0, 30) : 'set ws:// URL';
    }
    case 'file':
    case 'file in':
    case 'excel in':
    case 'excel out': {
      const fType = String(node.filenameType || 'str');
      const raw = String(node.filename || '').trim();
      if (!raw) return 'msg.filename';
      return fType !== 'str' ? `${fType}.${raw}` : raw;
    }
    case 'range':
      return `${node.minin ?? 0}..${node.maxin ?? 100} → ${node.minout ?? 0}..${node.maxout ?? 1}`;
    case 'delay':
      return node.pauseType === 'rate'
        ? `${node.rate || 1}/${node.rateUnits || 's'}`
        : `${node.timeout || 1} ${node.timeoutUnits || 'seconds'}`;
    case 'trigger':
      return `${node.op1 ?? '1'} → ${node.duration ?? 2}${node.units ?? 's'} → ${node.op2 ?? '0'}`;
    case 'template':
      return String(node.template || '').slice(0, 28);
    case 'rbe':
      return `${String(node.func || 'rbe')} · ${String(node.property || 'payload')}`;
    case 'sort':
      return `${String(node.order || 'ascending')} · ${String(node.target || 'payload')}`;
    case 'csv':
      return `sep: ${String(node.sep || ',')}`;
    case 'ui_gauge':
    case 'ui_chart':
      return `${String(node.label || 'Widget')} (${String(node.unit || '')})`;
    case 'tcp in':
    case 'tcp out':
    case 'udp in':
    case 'udp out': {
      const h = String(node.host || '').trim();
      const p = String(node.port || '').trim();
      if (!p) return node.type.endsWith('in') ? 'set listen port' : 'set host & port';
      return `${h || '0.0.0.0'}:${p}`;
    }
    case 'modbus tcp': {
      const h = String(node.host || '').trim();
      const p = String(node.port || '').trim();
      return h && p ? `${h}:${p} · FC${node.fc || 3}` : 'set host & port';
    }
    case 'modbus rtu': {
      if (node.transport === 'serial') {
        const sp = String(node.serialPort || '').trim();
        return sp ? `${sp} · FC${node.fc || 3}` : 'set serial port';
      }
      const h = String(node.host || '').trim();
      const p = String(node.port || '').trim();
      return h && p ? `${h}:${p} · FC${node.fc || 3}` : 'set host & port';
    }
    case 'slmp':
    case 'mc protocol': {
      const h = String(node.host || '').trim();
      const p = String(node.port || '').trim();
      return h && p ? `${h}:${p} · ${node.device || 'D'}${node.address ?? 0}` : 'set host & port';
    }
    case 'fins': {
      const h = String(node.host || '').trim();
      const p = String(node.port || '').trim();
      return h && p ? `${h}:${p} · ${node.area || 'DM'}${node.address ?? 0}` : 'set host & port';
    }
    case 's7': {
      const h = String(node.host || '').trim();
      const p = String(node.port || '').trim();
      return h && p ? `${h}:${p} · ${node.area || 'DB'}${node.area === 'DB' ? node.dbNumber ?? 1 : ''}` : 'set host & port';
    }
    case 'ethernet ip':
    case 'cip': {
      const h = String(node.host || '').trim();
      const p = String(node.port || '').trim();
      const tag = String(node.tag || '').trim();
      return h && p ? `${h}:${p}${tag ? ` · ${tag.slice(0, 14)}` : ''}` : 'set host & port';
    }
    case 'coap': {
      const h = String(node.host || '').trim();
      const p = String(node.port || '').trim();
      return h && p ? `${node.method || 'GET'} ${h}:${p}` : 'set host & port';
    }
    case 'rest api': {
      const b = String(node.baseUrl || node.url || '').trim();
      return b ? `${node.method || 'GET'} ${b.replace(/^https?:\/\//i, '').slice(0, 22)}` : 'set base URL';
    }
    case 'canbus':
    case 'canopen': {
      if (node.transport === 'socketcan') {
        const iface = String(node.interface || '').trim();
        return iface || 'set interface';
      }
      const h = String(node.host || '').trim();
      const p = String(node.port || '').trim();
      return h && p ? `slcan ${h}:${p}` : 'set host & port';
    }
    case 'opcua client': {
      const ep = String(node.endpoint || '').trim();
      return ep ? `${node.action || 'read'} · ${ep.replace(/^opc\.tcp:\/\//i, '').slice(0, 18)}` : 'set opc.tcp:// URL';
    }
    case 'opcua server': {
      const p = String(node.port || '').trim();
      return p ? `port :${p}` : 'set port';
    }
    case 'ethercat': {
      const iface = String(node.interface || '').trim();
      return iface ? `${iface} · slave ${node.slavePosition ?? 0}` : 'set NIC interface';
    }
    case 'profinet': {
      const t = String(node.host || node.interface || '').trim();
      return t ? `${t}` : 'set host / interface';
    }
    case 'profibus': {
      const sp = String(node.serialPort || '').trim();
      return sp ? `${sp} · addr ${node.stationAddress ?? 2}` : 'set serial port';
    }
    case 'modbus tcp server':
    case 'slmp server':
    case 'mc protocol server':
    case 's7 server':
    case 'ethernet ip server':
    case 'cip server':
    case 'coap server':
    case 'profinet server': {
      const p = String(node.port || '').trim();
      return p ? `listen :${p}` : 'set listen port';
    }
    case 'modbus rtu server': {
      if (node.transport === 'serial') {
        const sp = String(node.serialPort || '').trim();
        return sp ? `rtu ${sp}` : 'set serial port';
      }
      const p = String(node.port || '').trim();
      return p ? `rtu :${p}` : 'set listen port';
    }
    case 'fins server': {
      const p = String(node.port || '').trim();
      return p ? `${String(node.transport || 'udp').toUpperCase()} :${p}` : 'set listen port';
    }
    case 'canbus server':
    case 'canopen server': {
      if (node.transport === 'socketcan') {
        const iface = String(node.interface || '').trim();
        return iface || 'set interface';
      }
      const p = String(node.port || '').trim();
      return p ? `slcan :${p}` : 'set listen port';
    }
    case 'profibus server': {
      const sp = String(node.serialPort || '').trim();
      return sp ? `slave ${sp}` : 'set serial port';
    }
    case 'ethercat server': {
      const iface = String(node.interface || '').trim();
      return iface ? `slave ${iface}` : 'set NIC interface';
    }
    case 'ui_text':
    case 'ui_button':
    case 'ui_switch':
    case 'ui_template':
      return String(node.group || 'Dashboard');
    case 'ui_media': {
      const src = String(node.source || '').trim();
      const kind = String(node.mediaType || 'auto').toUpperCase();
      return src ? `${kind} · ${src.replace(/^https?:\/\//i, '').slice(0, 18)}` : `${kind} · msg.payload`;
    }
    default:
      return node.name ? String(node.name) : def?.paletteLabel || node.type;
  }
}

function shortParamLabel(raw: string): string {
  const cleaned = raw
    .replace(/\([^)]*\)/g, '')
    .trim()
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z0-9_]/g, '')
    .toUpperCase();
  if (!cleaned) return 'PROP';
  return cleaned.length > 7 ? cleaned.slice(0, 7) : cleaned;
}

function formatInlineFieldValue(val: unknown, isBool: boolean, isComplex: boolean): string | undefined {
  if (isBool) return val ? 'true' : 'false';
  if (val === undefined || val === null) return '';
  if (typeof val === 'string') {
    if (!isComplex) return undefined;
    const first = val.split('\n').find((l) => l.trim().length > 0) || '';
    return first.trim().slice(0, 26);
  }
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (Array.isArray(val)) return `[${val.length} item${val.length === 1 ? '' : 's'}]`;
  if (typeof val === 'object') {
    const keys = Object.keys(val as Record<string, unknown>);
    return keys.length === 0 ? '{}' : `{${keys.slice(0, 2).join(', ')}}`;
  }
  return String(val);
}

export function getInlineParams(node: FlowNode, def?: NodeDefinition): InlineParamSpec[] {
  const explicit = getCuratedInlineParams(node);
  if (explicit && explicit.length >= 2) return explicit;
  if (explicit && explicit.length === 1 && (!def?.fields || def.fields.length === 0)) return explicit;

  // Auto-derive first 2 main properties from NodeDefinition fields for every node type
  const fields = (def?.fields || []).filter(
    (f) =>
      f.key !== 'name' &&
      f.key !== 'info' &&
      f.type !== 'injectProps' &&
      f.type !== 'envList',
  );
  const existingKeys = new Set((explicit || []).map((p) => p.key));
  const preferred = fields.filter(
    (f) =>
      !existingKeys.has(f.key) &&
      (f.type === 'text' ||
        f.type === 'number' ||
        f.type === 'select' ||
        f.type === 'boolean' ||
        f.type === 'typedInput' ||
        f.type === 'color' ||
        f.type === 'password'),
  );
  const secondary = fields.filter(
    (f) => !existingKeys.has(f.key) && !preferred.includes(f),
  );
  const candidates = [...preferred, ...secondary];

  const result: InlineParamSpec[] = [...(explicit || [])];
  for (const f of candidates) {
    if (result.length >= 2) break;
    const isPassword = f.type === 'password';
    const isBool = f.type === 'boolean';
    const isComplex =
      f.type === 'code' ||
      f.type === 'textarea' ||
      f.type === 'json' ||
      f.type === 'rules' ||
      f.type === 'changeRules' ||
      f.type === 'multiselect';
    const current = node[f.key] ?? f.default ?? def?.defaultProps?.[f.key];
    const spec: InlineParamSpec = {
      key: f.key,
      label: shortParamLabel(f.label || f.key),
      placeholder: f.placeholder || (isBool ? 'true/false' : undefined),
      isPassword,
      readOnly: isPassword || isComplex || isBool,
    };
    if (isPassword) {
      spec.valueOverride = String(current ?? '').length > 0 ? '••••••' : '';
    } else {
      const formatted = formatInlineFieldValue(current, isBool, isComplex);
      if (formatted !== undefined) spec.valueOverride = formatted;
    }
    result.push(spec);
  }

  return result;
}

function getCuratedInlineParams(node: FlowNode): InlineParamSpec[] | null {
  switch (node.type) {
    case 'inject':
      return [
        { key: 'payload', label: 'PAYLOAD', placeholder: 'timestamp' },
        { key: 'topic', label: 'TOPIC' },
        { key: 'repeat', label: 'REPEAT', placeholder: 'sec' },
      ];
    case 'debug':
      return [
        {
          key: 'complete',
          label: 'PROP',
          valueOverride:
            node.targetType === 'full'
              ? 'msg'
              : String(node.complete === 'false' || !node.complete ? 'payload' : node.complete),
        },
      ];
    case 'split':
      return [{ key: 'splt', label: 'SEP', placeholder: '\\n' }];
    case 'join':
      return [
        { key: 'joiner', label: 'JOIN', placeholder: ',' },
        { key: 'count', label: 'COUNT' },
      ];
    case 'switch': {
      const rules = Array.isArray(node.rules)
        ? (node.rules as Array<{ t: string; v?: unknown }>)
        : [];
      const rows: InlineParamSpec[] = [{ key: 'property', label: 'PROP', placeholder: 'payload' }];
      rules.slice(0, 4).forEach((r, idx) => {
        const display =
          r.t === 'else' || r.t === 'true' || r.t === 'false' || r.t === 'null' || r.t === 'nnull'
            ? r.t
            : `${opSymbol(r.t)} ${r.v ?? ''}`.trim();
        rows.push({
          key: `rule_${idx}`,
          label: `R${idx + 1}`,
          valueOverride: display,
          readOnly: true,
          ruleIndex: idx,
        });
      });
      return rows;
    }
    case 'range':
      return [
        { key: 'minin', label: 'MIN' },
        { key: 'maxin', label: 'MAX' },
      ];
    case 'delay':
      return [
        { key: 'timeout', label: 'WAIT' },
        { key: 'timeoutUnits', label: 'UNIT' },
      ];
    case 'http in':
      return [
        { key: 'method', label: 'METHOD' },
        { key: 'url', label: 'PATH' },
      ];
    case 'http response':
      return [{ key: 'statusCode', label: 'STATUS', placeholder: '200' }];
    case 'http request':
      return [
        { key: 'method', label: 'METHOD' },
        { key: 'url', label: 'URL' },
      ];
    case 'mqtt in':
    case 'mqtt out':
      return [
        { key: 'broker', label: 'BROKER', placeholder: 'mqtt://host:1883' },
        { key: 'topic', label: 'TOPIC', placeholder: node.type === 'mqtt out' ? 'msg.topic' : 'sensors/#' },
      ];
    case 'websocket in':
    case 'websocket out': {
      const isServer = node.mode === 'server' || (!String(node.url || '').trim() && String(node.path || '').trim());
      return isServer
        ? [{ key: 'path', label: 'PATH', placeholder: '/ws/custom' }]
        : [{ key: 'url', label: 'URL', placeholder: 'wss://host/ws' }];
    }
    case 'file':
    case 'file in':
    case 'excel in':
    case 'excel out':
      return [{ key: 'filename', label: 'PATH', placeholder: 'C:\\path\\file or msg.var' }];
    case 'csv':
      return [{ key: 'sep', label: 'SEP', placeholder: ',' }];
    case 'sort':
      return [
        { key: 'target', label: 'PROP' },
        { key: 'order', label: 'ORDER' },
      ];
    case 'rbe':
      return [
        { key: 'property', label: 'PROP' },
        { key: 'gap', label: 'GAP' },
      ];
    case 'ui_gauge':
      return [
        { key: 'min', label: 'MIN' },
        { key: 'max', label: 'MAX' },
      ];
    case 'powershell':
      return [
        { key: 'shell', label: 'SHELL', placeholder: 'auto' },
        { key: 'timeout', label: 'SEC', placeholder: '15' },
      ];
    case 'script':
      return [
        { key: 'language', label: 'LANG', placeholder: 'python' },
        { key: 'timeout', label: 'SEC', placeholder: '15' },
      ];
    case 'tcp in':
    case 'tcp out':
    case 'udp in':
    case 'udp out':
    case 'coap':
      return [
        { key: 'host', label: 'HOST', placeholder: 'user IP' },
        { key: 'port', label: 'PORT', placeholder: 'port' },
      ];
    case 'modbus tcp':
      return [
        { key: 'host', label: 'HOST', placeholder: 'PLC IP' },
        { key: 'address', label: 'ADDR', placeholder: '0' },
      ];
    case 'modbus rtu':
      return node.transport === 'serial'
        ? [
            { key: 'serialPort', label: 'PORT', placeholder: 'COM / tty' },
            { key: 'address', label: 'ADDR', placeholder: '0' },
          ]
        : [
            { key: 'host', label: 'HOST', placeholder: 'gateway IP' },
            { key: 'port', label: 'PORT', placeholder: 'port' },
          ];
    case 'slmp':
    case 'mc protocol':
      return [
        { key: 'host', label: 'HOST', placeholder: 'PLC IP' },
        { key: 'device', label: 'DEV', placeholder: 'D' },
      ];
    case 'fins':
      return [
        { key: 'host', label: 'HOST', placeholder: 'PLC IP' },
        { key: 'area', label: 'AREA', placeholder: 'DM' },
      ];
    case 's7':
      return [
        { key: 'host', label: 'HOST', placeholder: 'PLC IP' },
        { key: 'area', label: 'AREA', placeholder: 'DB' },
      ];
    case 'ethernet ip':
    case 'cip':
      return [
        { key: 'host', label: 'HOST', placeholder: 'PLC IP' },
        { key: 'tag', label: 'TAG', placeholder: 'tag name' },
      ];
    case 'rest api':
      return [
        { key: 'method', label: 'METHOD', placeholder: 'GET' },
        { key: 'baseUrl', label: 'URL', placeholder: 'https://...' },
      ];
    case 'canbus':
    case 'canopen':
      return node.transport === 'socketcan'
        ? [{ key: 'interface', label: 'IFACE', placeholder: 'can0' }]
        : [
            { key: 'host', label: 'HOST', placeholder: 'slcan IP' },
            { key: 'port', label: 'PORT', placeholder: 'port' },
          ];
    case 'opcua client':
      return [{ key: 'endpoint', label: 'URL', placeholder: 'opc.tcp://...' }];
    case 'opcua server':
      return [{ key: 'port', label: 'PORT', placeholder: '4840' }];
    case 'ethercat':
      return [{ key: 'interface', label: 'NIC', placeholder: 'eth0' }];
    case 'profinet':
      return [{ key: 'host', label: 'HOST', placeholder: 'device IP' }];
    case 'ui_media':
      return [
        { key: 'mediaType', label: 'TYPE', placeholder: 'auto' },
        { key: 'source', label: 'SRC', placeholder: 'msg.payload' },
      ];
    case 'ui_template':
      return [
        { key: 'language', label: 'LANG', placeholder: 'html' },
        { key: 'group', label: 'GROUP', placeholder: 'Overview' },
      ];
    case 'profibus':
      return [{ key: 'serialPort', label: 'PORT', placeholder: 'tty / COM' }];
    case 'modbus tcp server':
    case 'slmp server':
    case 'mc protocol server':
    case 's7 server':
    case 'ethernet ip server':
    case 'cip server':
    case 'coap server':
    case 'profinet server':
      return [{ key: 'port', label: 'PORT', placeholder: 'port' }];
    case 'modbus rtu server':
      return node.transport === 'serial'
        ? [{ key: 'serialPort', label: 'PORT', placeholder: 'COM / tty' }]
        : [{ key: 'port', label: 'PORT', placeholder: '5021' }];
    case 'fins server':
      return [
        { key: 'transport', label: 'MODE', placeholder: 'udp/tcp' },
        { key: 'port', label: 'PORT', placeholder: '9600' },
      ];
    case 'canbus server':
    case 'canopen server':
      return node.transport === 'socketcan'
        ? [{ key: 'interface', label: 'IFACE', placeholder: 'can0' }]
        : [{ key: 'port', label: 'PORT', placeholder: 'port' }];
    case 'profibus server':
      return [{ key: 'serialPort', label: 'PORT', placeholder: 'tty / COM' }];
    case 'ethercat server':
      return [{ key: 'interface', label: 'NIC', placeholder: 'eth0' }];
    default:
      return null;
  }
}

function opSymbol(op: string): string {
  switch (op) {
    case 'eq': return '==';
    case 'neq': return '!=';
    case 'lt': return '<';
    case 'lte': return '<=';
    case 'gt': return '>';
    case 'gte': return '>=';
    case 'cont': return 'contains';
    case 'regex': return 'regex';
    case 'btwn': return 'between';
    default: return op;
  }
}
