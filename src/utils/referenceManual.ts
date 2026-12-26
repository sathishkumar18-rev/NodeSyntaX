import { SHORTCUT_GROUPS } from '../data/shortcuts';
import { NODE_HELP_DOCS, type NodeHelpEntry } from '../data/nodeHelp';
import type { InstalledPackage, NodeDefinition, NodeFieldDef } from '../types/flow';
import { getSmartPlaceholder } from './fieldPlaceholder';
import { getNodeStyle } from './nodeColors';

export interface ReferenceManualOptions {
  palette: NodeDefinition[];
  packages: InstalledPackage[];
  flowsCount: number;
  activeNodesCount: number;
}

interface GlobalVarDoc {
  path: string;
  type: string;
  description: string;
  example: string;
}

const RTC_GLOBALS: GlobalVarDoc[] = [
  { path: 'rtc.iso', type: 'string', description: 'Current UTC timestamp in ISO-8601 format.', example: '2026-12-23T08:40:12.345Z' },
  { path: 'rtc.date', type: 'string', description: 'Current UTC date (YYYY-MM-DD).', example: '2026-12-23' },
  { path: 'rtc.time', type: 'string', description: 'Current UTC time (HH:MM:SS).', example: '08:40:12' },
  { path: 'rtc.localDate', type: 'string', description: 'Server local date string.', example: '2026-12-23' },
  { path: 'rtc.localTime', type: 'string', description: 'Server local time string.', example: '08:40:12' },
  { path: 'rtc.timestamp', type: 'number', description: 'Unix epoch time in milliseconds.', example: '1798015212345' },
  { path: 'rtc.unix', type: 'number', description: 'Unix epoch time in seconds.', example: '1798015212' },
  { path: 'rtc.year', type: 'number', description: '4-digit year.', example: '2026' },
  { path: 'rtc.month', type: 'number', description: 'Month number (1–12).', example: '12' },
  { path: 'rtc.day', type: 'number', description: 'Day of month (1–31).', example: '23' },
  { path: 'rtc.dayOfWeek', type: 'number', description: 'Day index (0 = Sunday .. 6 = Saturday).', example: '3' },
  { path: 'rtc.weekday', type: 'string', description: 'Full weekday name.', example: 'Wednesday' },
  { path: 'rtc.hour', type: 'number', description: 'Hour (0–23).', example: '8' },
  { path: 'rtc.minute', type: 'number', description: 'Minute (0–59).', example: '40' },
  { path: 'rtc.second', type: 'number', description: 'Second (0–59).', example: '12' },
  { path: 'rtc.ms', type: 'number', description: 'Millisecond (0–999).', example: '345' },
  { path: 'rtc.timezone', type: 'string', description: 'IANA timezone identifier of the server.', example: 'UTC' },
  { path: 'rtc.tzOffsetMinutes', type: 'number', description: 'Timezone offset from UTC in minutes.', example: '0' },
];

const SYSTEM_GLOBALS: GlobalVarDoc[] = [
  { path: 'system.hostname', type: 'string', description: 'Host machine network name.', example: 'localhost' },
  { path: 'system.platform', type: 'string', description: 'OS platform identifier.', example: 'linux' },
  { path: 'system.type', type: 'string', description: 'OS name returned by os.type().', example: 'Linux' },
  { path: 'system.release', type: 'string', description: 'OS kernel release string.', example: '6.x' },
  { path: 'system.arch', type: 'string', description: 'CPU architecture (x64, arm64, etc.).', example: 'x64' },
  { path: 'system.uptimeSec', type: 'number', description: 'Host OS uptime in seconds.', example: '14734' },
  { path: 'system.uptimeHuman', type: 'string', description: 'Readable uptime string.', example: '4h 5m 34s' },
  { path: 'system.nodeVersion', type: 'string', description: 'Node.js runtime version.', example: 'v22.24.0' },
  { path: 'system.pid', type: 'number', description: 'Current NodeSyntaX server process ID.', example: '1234' },
  { path: 'system.cwd', type: 'string', description: 'Server working directory path.', example: '/app/applet' },
  { path: 'system.cpuCount', type: 'number', description: 'Number of logical CPU cores.', example: '4' },
  { path: 'system.cpuModel', type: 'string', description: 'Primary CPU model string.', example: 'Intel Xeon / AMD EPYC' },
  { path: 'system.cpuSpeedMHz', type: 'number', description: 'Nominal CPU clock speed in MHz.', example: '2400' },
  { path: 'system.loadAvg', type: 'object', description: '1m, 5m, and 15m OS load averages.', example: '{ "1m": 0.25, "5m": 0.2, "15m": 0.18 }' },
  { path: 'system.totalMemMB', type: 'number', description: 'Total system RAM in MB.', example: '8192' },
  { path: 'system.freeMemMB', type: 'number', description: 'Available free RAM in MB.', example: '6120' },
  { path: 'system.usedMemMB', type: 'number', description: 'Currently used RAM in MB.', example: '2072' },
  { path: 'system.memUsagePct', type: 'number', description: 'RAM utilization percentage (0–100).', example: '25.3' },
  { path: 'system.processMemMB', type: 'number', description: 'NodeSyntaX server RSS memory in MB.', example: '118.4' },
  { path: 'system.endianness', type: 'string', description: 'CPU byte order (LE or BE).', example: 'LE' },
  { path: 'system.homeDir', type: 'string', description: 'Server OS home directory.', example: '/root' },
  { path: 'system.tmpDir', type: 'string', description: 'OS temporary directory.', example: '/tmp' },
  { path: 'system.user', type: 'string', description: 'Current OS user name.', example: 'node' },
  { path: 'system.networkInterfaces', type: 'object', description: 'Map of interface names to IPv4/IPv6 addresses.', example: '{ "eth0": ["10.0.0.5"] }' },
];

const APP_GLOBALS: GlobalVarDoc[] = [
  { path: 'app.name', type: 'string', description: 'Runtime application name.', example: 'NodeSyntaX' },
  { path: 'app.running', type: 'boolean', description: 'True when the flow runtime is active.', example: 'true' },
  { path: 'app.deployedAt', type: 'string | null', description: 'ISO timestamp of last deploy.', example: '2026-12-23T08:26:14.885Z' },
  { path: 'app.flowCount', type: 'number', description: 'Total active flow tabs.', example: '3' },
  { path: 'app.nodeCount', type: 'number', description: 'Total deployed active nodes.', example: '34' },
  { path: 'app.activeTimers', type: 'number', description: 'Running repeat Inject timers.', example: '1' },
  { path: 'app.npmPackageCount', type: 'number', description: 'Installed npm packages count.', example: '2' },
  { path: 'app.httpEndpointCount', type: 'number', description: 'Registered HTTP In endpoints.', example: '1' },
  { path: 'app.mqttTopicCount', type: 'number', description: 'Active MQTT topic subscriptions.', example: '0' },
  { path: 'app.fileCount', type: 'number', description: 'Files stored in local workspace data.', example: '1' },
];

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatFieldType(f: NodeFieldDef): string {
  switch (f.type) {
    case 'typedInput':
      return f.types ? f.types.slice(0, 4).join(' | ') : 'typed';
    case 'boolean':
      return 'boolean';
    case 'number':
      return 'number';
    case 'select':
      return 'enum';
    case 'json':
      return 'json';
    case 'code':
      return f.language || 'code';
    case 'password':
      return 'secret';
    case 'rules':
      return 'rules[]';
    case 'color':
      return 'color';
    case 'textarea':
      return 'text (multi)';
    default:
      return 'string';
  }
}

function guessSampleValue(name: string, type?: string): unknown {
  const n = name.toLowerCase();
  const t = (type || '').toLowerCase();
  if (n.includes('error')) return { message: 'Connection timed out', source: { id: 'n1', type: 'http request' } };
  if (n.includes('status')) return { fill: 'green', shape: 'dot', text: 'connected' };
  if (n.includes('header')) return { 'content-type': 'application/json' };
  if (n.includes('topic')) return 'sensors/room1/temp';
  if (n.includes('url')) return 'https://api.example.com/data';
  if (n.includes('method')) return 'POST';
  if (n.includes('to') || n.includes('email')) return 'user@example.com';
  if (n.includes('subject')) return 'NodeSyntaX Alert';
  if (n.includes('file') || n.includes('path')) return 'reports/output.xlsx';
  if (n.includes('sheet')) return 'Sheet1';
  if (n.includes('query') || n.includes('sql')) return 'SELECT * FROM users LIMIT 10';
  if (n.includes('params')) return [10];
  if (n.includes('rows') || n.includes('records') || t.includes('array')) return [{ id: 1, name: 'Alpha', value: 42 }];
  if (n.includes('code') || n.includes('statuscode')) return 200;
  if (t.includes('bool')) return true;
  if (t.includes('number') || n.includes('count') || n.includes('value') || n.includes('port')) return 42;
  if (t.includes('buffer')) return '<Buffer 89 50 4e 47 ...>';
  if (t.includes('object') || t.includes('json')) return { value: 24.6, unit: 'C', ok: true };
  if (n === 'payload') return 'hello world';
  return 'example_value';
}

function buildSampleInputCode(typeKey: string, def: NodeDefinition, doc?: NodeHelpEntry): string {
  if (doc?.sampleInput) {
    return doc.sampleInput;
  }
  if (doc?.inputs && doc.inputs.length > 0) {
    const sample: Record<string, unknown> = {};
    for (const inp of doc.inputs) {
      const key = inp.name.replace(/^msg\./, '').split(' ')[0];
      if (!key) continue;
      sample[key] = guessSampleValue(key, inp.type);
    }
    return `// Example input msg for "${typeKey}"\nconst msg = ${JSON.stringify(sample, null, 2)};\nreturn msg;`;
  }
  const fields = (def.fields || []).filter(
    (f) => f.key !== 'name' && f.key !== 'info' && f.type !== 'password',
  );
  if (fields.length > 0 && (def.inputs ?? 0) > 0) {
    const sample: Record<string, unknown> = {
      topic: `${typeKey.replace(/\s+/g, '/')}/input`,
      payload: fields.some((f) => f.key.includes('sql') || f.key.includes('query'))
        ? 'SELECT 1'
        : { value: 42, status: 'ok' },
    };
    const firstKey = fields[0].key;
    if (firstKey && !(firstKey in sample) && fields[0].type !== 'code' && fields[0].type !== 'boolean') {
      sample[firstKey] = def.defaultProps?.[firstKey] ?? guessSampleValue(firstKey, fields[0].type);
    }
    return `// Sample input msg${def.packageName ? ` (${def.packageName})` : ''}\nconst msg = ${JSON.stringify(sample, null, 2)};\nreturn msg;`;
  }
  return `// Standard input message\nconst msg = {\n  topic: "${typeKey}",\n  payload: "example data"\n};\nreturn msg;`;
}

function buildSampleOutputCode(typeKey: string, def: NodeDefinition, doc?: NodeHelpEntry): string {
  if (doc?.sampleOutput) {
    return doc.sampleOutput;
  }
  if (doc?.outputs && doc.outputs.length > 0) {
    const sample: Record<string, unknown> = { _msgid: 'a1b2c3d4e5f6' };
    for (const out of doc.outputs) {
      const rawKey = out.name.replace(/^msg\./, '').split(' ')[0];
      if (!rawKey || rawKey.startsWith('output')) {
        sample.payload = guessSampleValue('payload', out.type);
      } else {
        sample[rawKey] = guessSampleValue(rawKey, out.type);
      }
    }
    return `// Expected output msg from "${typeKey}"\nconst result = ${JSON.stringify(sample, null, 2)};`;
  }
  const sample: Record<string, unknown> = {
    _msgid: 'a1b2c3d4e5f6',
    topic: `${typeKey.replace(/\s+/g, '/')}/output`,
    payload: (def.outputs ?? 0) > 0 ? { ok: true, value: 42 } : null,
  };
  return `// Typical output msg${def.packageName ? ` (${def.packageName})` : ''}\nconst result = ${JSON.stringify(sample, null, 2)};`;
}

function renderCodeBlock(title: string, code: string): string {
  const safeCode = esc(code);
  return `
    <div class="code-box">
      <div class="code-head">
        <span>${esc(title)}</span>
        <button type="button" class="copy-btn" data-copy>Copy</button>
      </div>
      <pre><code>${safeCode}</code></pre>
    </div>`;
}

function renderGlobalTable(rows: GlobalVarDoc[]): string {
  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Variable Path</th>
            <th>Type</th>
            <th>Description</th>
            <th>Example Value</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) => `
            <tr>
              <td><code class="path-code">global.get("${esc(r.path)}")</code></td>
              <td><span class="type-badge">${esc(r.type)}</span></td>
              <td>${esc(r.description)}</td>
              <td><code>${esc(r.example)}</code></td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>`;
}

function renderNodeCard(def: NodeDefinition): string {
  const doc = NODE_HELP_DOCS[def.type];
  const style = getNodeStyle(def.type, def);
  const isNpm = def.source === 'npm';
  const category = (def.category || 'general').toLowerCase();
  const label = def.paletteLabel || def.type;
  const summary =
    doc?.summary ||
    def.help ||
    (isNpm
      ? `Installed Node-RED npm package node from "${def.packageName || def.type}". Configure properties below or override dynamically using incoming msg fields.`
      : 'Configurable NodeSyntaX node.');

  const fields = (def.fields || []).filter((f) => f.key !== 'info');
  const fieldsHtml = fields.length
    ? `
      <div class="sub-head">Properties</div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Property</th>
              <th>Key</th>
              <th>Type</th>
              <th>Hint / Example</th>
            </tr>
          </thead>
          <tbody>
            ${fields
              .map(
                (f) => `
              <tr>
                <td><strong>${esc(f.label || f.key)}</strong></td>
                <td><code>msg.${esc(f.key)}</code></td>
                <td><span class="type-badge">${esc(formatFieldType(f))}</span></td>
                <td class="muted">${esc(getSmartPlaceholder(f, def))}</td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>`
    : '';

  const inputsHtml =
    doc?.inputs && doc.inputs.length
      ? `
      <div class="sub-head">Inputs</div>
      <ul class="port-list">
        ${doc.inputs
          .map(
            (p) =>
              `<li><code>${esc(p.name)}</code>${p.type ? ` <span class="type-badge">${esc(p.type)}</span>` : ''} — ${esc(p.description)}</li>`,
          )
          .join('')}
      </ul>`
      : '';

  const outputsHtml =
    doc?.outputs && doc.outputs.length
      ? `
      <div class="sub-head">Outputs</div>
      <ul class="port-list">
        ${doc.outputs
          .map(
            (p) =>
              `<li><code>${esc(p.name)}</code>${p.type ? ` <span class="type-badge">${esc(p.type)}</span>` : ''} — ${esc(p.description)}</li>`,
          )
          .join('')}
      </ul>`
      : '';

  const detailsHtml =
    doc?.details && doc.details.length
      ? `<ul class="bullet-list">${doc.details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>`
      : '';

  const tipsHtml =
    doc?.tips && doc.tips.length
      ? `<div class="tip-box"><strong>Tips</strong><ul>${doc.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`
      : '';

  const troubleshootingHtml =
    doc?.troubleshooting && doc.troubleshooting.length
      ? `<div class="warn-box"><strong>Common Fixes / Troubleshooting</strong><ul>${doc.troubleshooting.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`
      : '';

  const resourcesHtml =
    doc?.resources && doc.resources.length
      ? `
      <div class="sub-head">Setup &amp; Resources</div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Item</th><th>Detail / Command</th></tr></thead>
          <tbody>
            ${doc.resources
              .map(
                (r) => `
              <tr>
                <td><strong>${esc(r.label)}</strong></td>
                <td><code>${esc(r.detail)}</code></td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>`
      : '';

  const sampleIn = buildSampleInputCode(def.type, def, doc);
  const sampleOut = buildSampleOutputCode(def.type, def, doc);
  const extraExample = doc?.example
    ? renderCodeBlock(doc.example.title, doc.example.code)
    : '';

  const searchText = [
    def.type,
    label,
    category,
    def.packageName || '',
    summary,
    isNpm ? 'npm package' : 'builtin',
  ]
    .join(' ')
    .toLowerCase();

  return `
    <details class="node-card" data-node data-source="${isNpm ? 'npm' : 'builtin'}" data-category="${esc(category)}" data-search="${esc(searchText)}">
      <summary class="node-summary">
        <span class="node-swatch" style="background:${esc(style.headerBg)};color:${esc(style.headerText)}">${esc(category.slice(0, 3).toUpperCase())}</span>
        <span class="node-title-wrap">
          <span class="node-name">${esc(label)}</span>
          <span class="node-type">${esc(def.type)}${def.packageName ? ` · ${esc(def.packageName)}` : ''}</span>
        </span>
        <span class="node-badges">
          ${isNpm ? '<span class="badge npm">NPM</span>' : ''}
          <span class="badge cat">${esc(category.toUpperCase())}</span>
          <span class="badge ports">${def.inputs ?? 0} in / ${def.outputs ?? 0} out</span>
        </span>
      </summary>
      <div class="node-body">
        <p class="node-desc">${esc(summary)}</p>
        ${detailsHtml}
        ${inputsHtml}
        ${outputsHtml}
        <div class="code-grid">
          ${renderCodeBlock('Sample Input Code (msg)', sampleIn)}
          ${renderCodeBlock('Sample Output Code (msg)', sampleOut)}
        </div>
        ${extraExample}
        ${fieldsHtml}
        ${troubleshootingHtml}
        ${resourcesHtml}
        ${tipsHtml}
      </div>
    </details>`;
}

export function generateReferenceManualHtml(options: ReferenceManualOptions): string {
  const { palette, packages, flowsCount, activeNodesCount } = options;
  const generatedAt = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const sortedPalette = [...palette].sort((a, b) => {
    const ca = (a.category || '').localeCompare(b.category || '');
    if (ca !== 0) return ca;
    return (a.paletteLabel || a.type).localeCompare(b.paletteLabel || b.type);
  });
  const categories = Array.from(
    new Set(sortedPalette.map((d) => (d.category || 'general').toLowerCase())),
  ).sort();
  const npmCount = sortedPalette.filter((d) => d.source === 'npm').length;
  const builtinCount = sortedPalette.length - npmCount;

  const shortcutsHtml = SHORTCUT_GROUPS.map(
    (g) => `
      <div class="shortcut-group">
        <h3>${esc(g.title)}</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Shortcut</th><th>Action</th></tr></thead>
            <tbody>
              ${g.items
                .map(
                  (i) =>
                    `<tr><td><kbd>${esc(i.keys)}</kbd></td><td>${esc(i.description)}</td></tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>`,
  ).join('');

  const installedPkgsHtml = packages.length
    ? `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Package</th><th>Version</th><th>Status</th><th>Nodes</th><th>Description</th></tr></thead>
          <tbody>
            ${packages
              .map(
                (p) => `
              <tr>
                <td><code>${esc(p.name)}</code></td>
                <td>${esc(p.version)}</td>
                <td><span class="badge ${p.loaded ? 'ok' : 'err'}">${p.loaded ? 'LOADED' : 'ERROR'}</span></td>
                <td><code>${esc((p.nodes || []).join(', ') || '—')}</code></td>
                <td>${esc(p.error || p.description || '—')}</td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>`
    : `<p class="muted">No third-party npm packages are currently installed. Open <strong>Packages</strong> in the top header of NodeSyntaX to search and install Node-RED npm packages.</p>`;

  const categoryOptions = categories
    .map((c) => `<option value="${esc(c)}">${esc(c.toUpperCase())}</option>`)
    .join('');

  const nodeCardsHtml = sortedPalette.map(renderNodeCard).join('\n');

  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NodeSyntaX — Complete Reference Manual</title>
  <style>
    :root, [data-theme="dark"] {
      --bg: #030304;
      --panel: #08090b;
      --surface: #111317;
      --surface-2: #0d0f13;
      --code-bg: #050608;
      --border: #24272d;
      --border-strong: #3c424d;
      --text: #f3f4f6;
      --muted: #9ca3af;
      --subtle: #6b7280;
      --accent: #1de982;
      --accent-soft: rgba(29, 233, 130, 0.14);
      --danger: #ef4444;
      --danger-soft: rgba(239, 68, 68, 0.16);
      --warn: #f59e0b;
    }
    [data-theme="light"] {
      --bg: #f4f6f8;
      --panel: #ffffff;
      --surface: #ffffff;
      --surface-2: #f8fafc;
      --code-bg: #f1f5f9;
      --border: #d8dce3;
      --border-strong: #b8c0cc;
      --text: #111827;
      --muted: #4b5563;
      --subtle: #6b7280;
      --accent: #059669;
      --accent-soft: rgba(5, 150, 105, 0.12);
      --danger: #dc2626;
      --danger-soft: rgba(220, 38, 38, 0.12);
      --warn: #d97706;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--text);
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Inter, sans-serif;
      font-size: 14px;
      line-height: 1.6;
      scroll-behavior: smooth;
    }
    code, pre, kbd {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }

    /* Top bar */
    .topbar {
      position: sticky;
      top: 0;
      z-index: 40;
      height: 54px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 0 20px;
      background: var(--panel);
      border-bottom: 1px solid var(--border);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 800;
      font-size: 16px;
      letter-spacing: -0.02em;
      white-space: nowrap;
    }
    .brand-mark {
      width: 26px;
      height: 26px;
      border-radius: 5px;
      background: linear-gradient(135deg, #10b981, #1de982);
      color: #04140b;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      font-weight: 900;
    }
    .brand span.accent { color: var(--accent); }
    .brand small {
      font-weight: 500;
      font-size: 11px;
      color: var(--subtle);
      text-transform: uppercase;
      letter-spacing: 0.08em;
      border-left: 1px solid var(--border);
      padding-left: 10px;
    }
    .top-actions { display: flex; align-items: center; gap: 8px; }
    .btn {
      height: 32px;
      padding: 0 12px;
      border: 1px solid var(--border-strong);
      border-radius: 4px;
      background: var(--surface);
      color: var(--text);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .btn:hover { border-color: var(--accent); color: var(--accent); }
    .btn.active {
      background: var(--accent-soft);
      border-color: var(--accent);
      color: var(--accent);
    }

    /* Layout */
    .layout {
      display: grid;
      grid-template-columns: 270px minmax(0, 1fr);
      min-height: calc(100vh - 54px);
    }
    .sidebar {
      position: sticky;
      top: 54px;
      height: calc(100vh - 54px);
      overflow-y: auto;
      padding: 16px 14px 32px;
      background: var(--panel);
      border-right: 1px solid var(--border);
    }
    .search-box {
      width: 100%;
      height: 34px;
      padding: 0 10px;
      border: 1px solid var(--border-strong);
      border-radius: 4px;
      background: var(--code-bg);
      color: var(--text);
      font-size: 12.5px;
      margin-bottom: 14px;
    }
    .search-box:focus { outline: none; border-color: var(--accent); }
    .nav-label {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--subtle);
      margin: 14px 6px 6px;
    }
    .nav-link {
      display: block;
      padding: 6px 8px;
      border-radius: 4px;
      font-size: 12.5px;
      color: var(--muted);
      border-left: 2px solid transparent;
    }
    .nav-link:hover {
      background: var(--surface);
      color: var(--text);
      text-decoration: none;
    }
    .nav-link.active {
      background: var(--accent-soft);
      color: var(--accent);
      border-left-color: var(--accent);
      font-weight: 600;
    }
    .cat-pill-row { display: flex; flex-wrap: wrap; gap: 5px; padding: 2px 4px; }
    .cat-jump {
      font-size: 10px;
      font-family: ui-monospace, SFMono-Regular, monospace;
      padding: 2px 6px;
      border-radius: 3px;
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--muted);
      cursor: pointer;
    }
    .cat-jump:hover { border-color: var(--accent); color: var(--accent); }

    /* Main Content */
    .content {
      padding: 28px 36px 80px;
      max-width: 1120px;
      width: 100%;
    }
    .hero {
      padding: 24px 26px;
      border: 1px solid var(--border-strong);
      border-radius: 6px;
      background: linear-gradient(135deg, var(--surface) 0%, var(--surface-2) 100%);
      margin-bottom: 28px;
    }
    .hero h1 { margin: 0 0 8px; font-size: 26px; letter-spacing: -0.02em; }
    .hero p { margin: 0 0 16px; color: var(--muted); max-width: 720px; }
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: 10px;
    }
    .stat {
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: 4px;
      background: var(--panel);
    }
    .stat strong { display: block; font-size: 19px; color: var(--accent); }
    .stat span { font-size: 11px; color: var(--subtle); text-transform: uppercase; letter-spacing: 0.06em; }

    section.chapter {
      margin-bottom: 38px;
      scroll-margin-top: 72px;
    }
    section.chapter > h2 {
      font-size: 20px;
      margin: 0 0 12px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border-strong);
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .sec-num {
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-size: 12px;
      padding: 2px 7px;
      border-radius: 3px;
      background: var(--accent-soft);
      color: var(--accent);
    }
    h3 { font-size: 14.5px; margin: 18px 0 8px; color: var(--text); }
    p { margin: 0 0 10px; color: var(--muted); }
    .muted { color: var(--subtle); }
    .bullet-list, .port-list { margin: 6px 0 12px 18px; padding: 0; color: var(--muted); }
    .bullet-list li, .port-list li { margin-bottom: 5px; }

    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px; }
    .info-card {
      padding: 14px 16px;
      border: 1px solid var(--border);
      border-radius: 5px;
      background: var(--surface);
    }
    .info-card h4 { margin: 0 0 6px; font-size: 13.5px; color: var(--text); }
    .info-card.green { border-left: 3px solid var(--accent); }
    .info-card.red { border-left: 3px solid var(--danger); }

    .callout {
      padding: 12px 14px;
      border-left: 3px solid var(--accent);
      background: var(--accent-soft);
      border-radius: 0 4px 4px 0;
      margin: 12px 0;
      color: var(--text);
      font-size: 13px;
    }
    .callout.danger {
      border-left-color: var(--danger);
      background: var(--danger-soft);
    }

    /* Tables */
    .table-wrap {
      overflow-x: auto;
      border: 1px solid var(--border);
      border-radius: 4px;
      margin: 8px 0 14px;
      background: var(--surface);
    }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td {
      text-align: left;
      padding: 8px 10px;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    tr:last-child td { border-bottom: none; }
    th {
      font-size: 10.5px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--subtle);
      background: var(--surface-2);
    }
    kbd {
      display: inline-block;
      padding: 2px 6px;
      font-size: 11px;
      font-weight: 700;
      border: 1px solid var(--border-strong);
      border-radius: 3px;
      background: var(--code-bg);
      color: var(--text);
      white-space: nowrap;
    }
    .path-code { color: var(--accent); font-size: 11.5px; }
    .type-badge {
      display: inline-block;
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-size: 10px;
      padding: 1px 5px;
      border-radius: 3px;
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--muted);
    }
    .badge {
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-size: 10px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 3px;
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--muted);
    }
    .badge.npm { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }
    .badge.ok { border-color: var(--accent); color: var(--accent); }
    .badge.err { border-color: var(--danger); color: var(--danger); }

    /* Code blocks */
    .code-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 10px; margin: 10px 0; }
    .code-box {
      border: 1px solid var(--border);
      border-radius: 4px;
      overflow: hidden;
      background: var(--code-bg);
      margin: 8px 0;
    }
    .code-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 5px 10px;
      background: var(--surface-2);
      border-bottom: 1px solid var(--border);
      font-size: 11px;
      font-family: ui-monospace, SFMono-Regular, monospace;
      color: var(--subtle);
    }
    .copy-btn {
      font-size: 10.5px;
      font-weight: 600;
      padding: 2px 7px;
      border: 1px solid var(--border-strong);
      border-radius: 3px;
      background: var(--surface);
      color: var(--text);
      cursor: pointer;
    }
    .copy-btn:hover { border-color: var(--accent); color: var(--accent); }
    pre {
      margin: 0;
      padding: 10px 12px;
      overflow-x: auto;
      font-size: 12px;
      line-height: 1.5;
      color: var(--text);
    }

    /* Node Catalog Toolbar & Cards */
    .node-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin: 12px 0 14px;
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: 4px;
      background: var(--surface);
    }
    .filter-group { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    select.cat-select {
      height: 32px;
      padding: 0 8px;
      border: 1px solid var(--border-strong);
      border-radius: 4px;
      background: var(--code-bg);
      color: var(--text);
      font-size: 12px;
    }
    .node-card {
      border: 1px solid var(--border);
      border-radius: 5px;
      background: var(--surface);
      margin-bottom: 8px;
      overflow: hidden;
    }
    .node-card[open] { border-color: var(--accent); }
    summary.node-summary {
      list-style: none;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      cursor: pointer;
      user-select: none;
    }
    summary.node-summary::-webkit-details-marker { display: none; }
    summary.node-summary:hover { background: var(--surface-2); }
    .node-swatch {
      width: 40px;
      height: 28px;
      border-radius: 3px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-family: ui-monospace, SFMono-Regular, monospace;
      font-size: 10px;
      font-weight: 800;
      flex-shrink: 0;
    }
    .node-title-wrap { flex: 1; min-width: 0; }
    .node-name { display: block; font-weight: 700; font-size: 13px; text-transform: uppercase; letter-spacing: 0.02em; }
    .node-type { display: block; font-size: 11px; font-family: ui-monospace, SFMono-Regular, monospace; color: var(--subtle); }
    .node-badges { display: flex; flex-wrap: wrap; gap: 5px; justify-content: flex-end; }
    .node-body { padding: 14px 16px; border-top: 1px solid var(--border); background: var(--panel); }
    .node-desc { color: var(--text); font-size: 13px; margin-bottom: 10px; }
    .sub-head {
      font-size: 10.5px;
      font-weight: 700;
      font-family: ui-monospace, SFMono-Regular, monospace;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--subtle);
      margin: 12px 0 4px;
    }
    .tip-box {
      margin-top: 10px;
      padding: 10px 12px;
      border-radius: 4px;
      border: 1px solid var(--border);
      background: var(--surface-2);
      font-size: 12px;
    }
    .tip-box ul { margin: 4px 0 0 18px; padding: 0; color: var(--muted); }
    .warn-box {
      margin-top: 10px;
      padding: 10px 12px;
      border-radius: 4px;
      border: 1px solid rgba(245, 158, 11, 0.45);
      border-left: 3px solid var(--warn);
      background: rgba(245, 158, 11, 0.08);
      font-size: 12px;
    }
    .warn-box strong { color: var(--warn); }
    .warn-box ul { margin: 4px 0 0 18px; padding: 0; color: var(--muted); }
    .empty-msg { padding: 20px; text-align: center; color: var(--subtle); border: 1px dashed var(--border-strong); border-radius: 4px; display: none; }

    /* Responsive & Print */
    @media (max-width: 860px) {
      .layout { grid-template-columns: 1fr; }
      .sidebar { position: static; height: auto; border-right: none; border-bottom: 1px solid var(--border); }
      .content { padding: 20px 16px 60px; }
      .brand small { display: none; }
    }
    @media print {
      .topbar, .sidebar, .node-toolbar, .copy-btn { display: none !important; }
      .layout { display: block; }
      .content { max-width: none; padding: 0; }
      .node-card { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <span class="brand-mark">NC</span>
      <span>Node<span class="accent">SyntaX</span></span>
      <small>Reference Manual</small>
    </div>
    <div class="top-actions">
      <button type="button" class="btn" id="themeToggle">Light Mode</button>
      <button type="button" class="btn active" id="downloadBtn">Download HTML</button>
    </div>
  </header>

  <div class="layout">
    <aside class="sidebar">
      <input type="search" id="searchInput" class="search-box" placeholder="Search manual &amp; nodes... (eg: sql, rtc)" />
      <div class="nav-label">Contents</div>
      <nav id="tocNav">
        <a class="nav-link active" href="#getting-started">1. Getting Started</a>
        <a class="nav-link" href="#editor-controls">2. Editor &amp; Visual Indicators</a>
        <a class="nav-link" href="#shortcuts">3. Keyboard Shortcuts</a>
        <a class="nav-link" href="#globals">4. Live System &amp; RTC Globals</a>
        <a class="nav-link" href="#scripting">5. Scripting &amp; Templates</a>
        <a class="nav-link" href="#dashboard-media">6. Dashboard &amp; Media</a>
        <a class="nav-link" href="#integrations">7. Files, Excel, SQL, Mail &amp; AI</a>
        <a class="nav-link" href="#industrial">8. Industrial Protocols &amp; Fieldbus</a>
        <a class="nav-link" href="#resources">9. AI Setup, Drivers &amp; Troubleshooting</a>
        <a class="nav-link" href="#packages-io">10. Packages &amp; Import / Export</a>
        <a class="nav-link" href="#nodes">11. Node Reference (${sortedPalette.length})</a>
      </nav>
      <div class="nav-label">Jump to Category</div>
      <div class="cat-pill-row">
        ${categories
          .map(
            (c) => `<button type="button" class="cat-jump" data-cat-jump="${esc(c)}">${esc(c.toUpperCase())}</button>`,
          )
          .join('')}
      </div>
    </aside>

    <main class="content">
      <div class="hero">
        <h1>NodeSyntaX User &amp; Reference Manual</h1>
        <p>Complete offline HTML reference guide covering the visual flow editor, live runtime controls, keyboard shortcuts, built-in system and RTC global variables, dashboard &amp; media tools, industrial PLC/fieldbus protocols, driver install commands, troubleshooting, and every node with real sample input/output code.</p>
        <div class="stats">
          <div class="stat"><strong>${sortedPalette.length}</strong><span>Total Nodes</span></div>
          <div class="stat"><strong>${builtinCount}</strong><span>Built-In Nodes</span></div>
          <div class="stat"><strong>${npmCount}</strong><span>NPM Package Nodes</span></div>
          <div class="stat"><strong>${flowsCount} / ${activeNodesCount}</strong><span>Flows / Active Nodes</span></div>
          <div class="stat"><strong>${categories.length}</strong><span>Node Categories</span></div>
        </div>
        <p class="muted" style="margin:12px 0 0;font-size:11.5px;">Snapshot generated: ${esc(generatedAt)} · Works 100% offline in any browser.</p>
      </div>

      <!-- 1. Getting Started -->
      <section class="chapter" id="getting-started">
        <h2><span class="sec-num">01</span> Getting Started</h2>
        <p>NodeSyntaX is a Node-RED-compatible visual flow IDE and runtime. You build automations by dragging nodes from the left palette onto the canvas, connecting their output/input ports with wires (you can drag from either side!), configuring properties, and clicking <strong>Deploy</strong>.</p>
        <div class="grid-2">
          <div class="info-card">
            <h4>Top Navigation Header</h4>
            <ul class="bullet-list">
              <li><strong>Flows</strong> — Visual flow editor canvas and node palette.</li>
              <li><strong>Dashboard</strong> — Live operator dashboard view and layout editor.</li>
              <li><strong>Packages</strong> — Search, install, and manage Node-RED npm packages.</li>
              <li><strong>Import / Export</strong> — Paste or save/load flow JSON files.</li>
              <li><strong>Reference Manual</strong> — Opens or downloads this standalone offline HTML viewer.</li>
              <li><strong>Deploy</strong> — Bright red (<code>#dc2626</code>) when you have undeployed changes; switches to transparent <strong>Deployed</strong> once synced with the live runtime.</li>
            </ul>
          </div>
          <div class="info-card">
            <h4>Secondary Toolbar</h4>
            <ul class="bullet-list">
              <li><strong>Undo / Redo / Delete</strong> — Edit history and selection removal.</li>
              <li><strong>Show Details</strong> — Toggle inline details directly inside each node tile (<code>Ctrl+P</code>).</li>
              <li><strong>Start / Stop / Restart</strong> — Control the running flow engine. Editing is enabled when stopped (or deploy changes when running).</li>
              <li><strong>Import / Export / Arrange</strong> — Quick file actions and <code>Ctrl+G</code> auto-layout.</li>
              <li><strong>Keyboard Icon</strong> — Opens the in-app shortcuts overlay (<code>Ctrl+/</code>).</li>
            </ul>
          </div>
        </div>
        <div class="grid-2" style="margin-top:12px;">
          <div class="info-card green">
            <h4>SERVER RUNNING (Green)</h4>
            <p>Displayed in uppercase green text next to the Keyboard Shortcuts icon whenever the backend runtime server is healthy and connected.</p>
          </div>
          <div class="info-card red">
            <h4>SERVER NOT RUNNING (Blinking Red)</h4>
            <p>Plain blinking red text (no outer box) shown when the backend runtime stops or disconnects. Click it anytime to retry immediately; it reconnects automatically once the server comes back online.</p>
          </div>
        </div>
      </section>

      <!-- 2. Editor Controls & Visual Indicators -->
      <section class="chapter" id="editor-controls">
        <h2><span class="sec-num">02</span> Editor Controls, Show Details &amp; Visual Indicators</h2>
        <ul class="bullet-list">
          <li><strong>Show Details Toggle (<code>Ctrl + P</code>)</strong>: Located between Delete and Start/Stop. When <strong>enabled</strong>, each node displays its top properties inline inside the node body (password fields are masked). When <strong>disabled</strong>, nodes compact down cleanly to icon cap + label with a crisp green selection border.</li>
          <li><strong>Bidirectional Wire Dragging</strong>: You can drag a new wire from an <strong>output port → input port</strong> OR from an <strong>input port → output port</strong>. Press <code>Esc</code> or release on empty canvas to cancel.</li>
          <li><strong>Themes (4 Available)</strong>: Switch between <strong>Classic dark</strong>, <strong>Graphite</strong>, <strong>Light</strong>, and <strong>Dark Graphite</strong>. In Classic dark and Light, nodes use a dark grey left icon cap with a colored icon and a colored right label section with white text.</li>
          <li><strong>Comment Nodes</strong>: Plain rectangle annotation boxes with customizable <strong>Text</strong>, <strong>Background Color</strong>, <strong>Text Color</strong>, and Reset — automatic contrast keeps text readable.</li>
          <li><strong>Smart Hint Placeholders</strong>: Empty input fields across the Properties sidebar, Editor Drawer, and inline node inputs show light-shaded <code>eg: (...)</code> hints so you immediately know the expected format.</li>
          <li><strong>Auto-Arrange (<code>Ctrl + G</code>)</strong>: Select multiple nodes and press <code>Ctrl+G</code> (or click <strong>Arrange</strong>) to align them neatly left-to-right. Press <code>Ctrl+Shift+G</code> to organize the entire active tab.</li>
          <li><strong>Error Wires &amp; Red Selected Outline</strong>: If a node encounters a connection or parameter error, its incoming wire turns <strong>red with a broken animated dash</strong>. Selecting a node in error outlines its border in <strong>red</strong>; the green selection border appears when there is no error.</li>
          <li><strong>Live Context Store</strong>: In the right sidebar Context tab, inspect <code>flow</code>, <code>node</code>, and <code>global</code> variables (including live <code>rtc</code>, <code>system</code>, and <code>app</code> data).</li>
          <li><strong>Enhanced Node Help &amp; Resources</strong>: Open the Help tab with no node selected for Quick Guides (standard PLC ports, copyable driver install commands, error decoder, and Reference Manual link). Select any node for real sample input/output code, troubleshooting fixes, and quick-copy <code>global.get(...)</code> snippets.</li>
        </ul>
      </section>

      <!-- 3. Keyboard Shortcuts -->
      <section class="chapter" id="shortcuts">
        <h2><span class="sec-num">03</span> Keyboard Shortcuts</h2>
        <p>On macOS, substitute <strong>Cmd</strong> for <strong>Ctrl</strong>.</p>
        ${shortcutsHtml}
      </section>

      <!-- 4. Live System & RTC Globals -->
      <section class="chapter" id="globals">
        <h2><span class="sec-num">04</span> Live System, RTC &amp; App Global Variables</h2>
        <p>NodeSyntaX automatically exposes live, read-only system and clock variables inside the <code>global</code> context store. Read them from <strong>Function</strong> nodes using <code>global.get("...")</code>, from <strong>Template</strong> nodes using Mustache syntax (<code>{{global.rtc.time}}</code>), or from any typed-input field set to <code>global</code>.</p>
        <div class="callout">
          <strong>Security note:</strong> Secret environment variables, API keys, and passwords are never exposed inside <code>global.system</code>. Root keys <code>rtc</code>, <code>system</code>, and <code>app</code> are protected against accidental overwrite from Function nodes.
        </div>
        ${renderCodeBlock(
          'Usage Examples in Function & Template Nodes',
          `// Function node — read live RTC & system stats
const nowIso = global.get("rtc.iso");
const today  = global.get("rtc.date");
const host   = global.get("system.hostname");
const memPct = global.get("system.memUsagePct");
const flows  = global.get("app.flowCount");

msg.payload = {
  timestamp: nowIso,
  date: today,
  host,
  memoryUsedPercent: memPct,
  activeFlows: flows,
};
return msg;

// Template node (Mustache)
// Report from {{global.system.hostname}} on {{global.rtc.date}} at {{global.rtc.time}} (RAM: {{global.system.memUsagePct}}%)`,
        )}
        <h3>RTC (Real-Time Clock) — <code>global.rtc.*</code></h3>
        ${renderGlobalTable(RTC_GLOBALS)}
        <h3>System Hardware &amp; OS — <code>global.system.*</code></h3>
        ${renderGlobalTable(SYSTEM_GLOBALS)}
        <h3>NodeSyntaX Runtime — <code>global.app.*</code></h3>
        ${renderGlobalTable(APP_GLOBALS)}
      </section>

      <!-- 5. Scripting & Templates -->
      <section class="chapter" id="scripting">
        <h2><span class="sec-num">05</span> Scripting, Function API &amp; Templates</h2>
        <p>In <strong>Function</strong> nodes, write JavaScript that transforms incoming <code>msg</code> objects and returns one or more messages.</p>
        ${renderCodeBlock(
          'Function Node Quick Reference',
          `// Access message payload and context
const value = Number(msg.payload);
const prev  = flow.get("lastValue") ?? 0;
flow.set("lastValue", value);

// Show status badge under node (green, yellow, red, blue, grey)
node.status({ fill: value > 80 ? "red" : "green", shape: "dot", text: "val=" + value });

// Log warnings or errors (triggers Catch node & red error wire!)
if (Number.isNaN(value)) {
  node.error("Invalid numeric payload", msg);
  return null;
}

// Send to multiple outputs: return [msgOut1, msgOut2];
msg.payload = { value, delta: value - prev, at: global.get("rtc.iso") };
return msg;`,
        )}
        <ul class="bullet-list">
          <li><strong>Script / PowerShell Nodes</strong>: Run Python, Node.js, Bash, gcc/g++, or PowerShell scripts installed on the host machine. Incoming <code>msg</code> is passed safely as JSON context.</li>
          <li><strong>Template &amp; UI Template Nodes</strong>: Support HTML, CSS, JavaScript, Mustache (<code>{{payload}}</code>, <code>{{global.rtc.time}}</code>), and custom dashboard markup for rich widgets.</li>
        </ul>
      </section>

      <!-- 6. Dashboard & Media -->
      <section class="chapter" id="dashboard-media">
        <h2><span class="sec-num">06</span> Dashboard &amp; Media Uploads</h2>
        <p>Click <strong>Dashboard</strong> in the top header to view live operator gauges, charts, buttons, tables, HTML templates, and media cards. Switch to Dashboard Edit mode to arrange widgets visually.</p>
        <ul class="bullet-list">
          <li><strong>MEDIA (UI) Node &amp; Dashboard Media Card</strong>: Display images (<code>png</code>, <code>jpg</code>, <code>webp</code>, <code>bmp</code>, <code>avif</code>, <code>ico</code>, <code>svg</code>), animated <strong>GIFs</strong>, <strong>videos</strong> (<code>mp4</code>, <code>webm</code>, <code>ogv</code>, <code>mov</code>), <strong>audio</strong> (<code>mp3</code>, <code>wav</code>, <code>ogg</code>, <code>m4a</code>), and <strong>PDF documents</strong> (<code>pdf</code>).</li>
          <li><strong>Direct Local Upload (25 MB max)</strong>: Upload media right from the Dashboard Editor, Right Sidebar, or Node Editor Drawer. Files are saved locally to <code>NodeSyntaX/data/media/</code> via <code>/api/media/upload</code> and served safely from <code>/api/media/:name</code> with strict MIME/extension validation (SVGs are served with a sandbox CSP header).</li>
          <li><strong>Dynamic Media Updates</strong>: Send a new URL, raw binary Buffer, data URI, or <code>{ url, mediaType, caption }</code> object in <code>msg.payload</code> (or <code>msg.url</code>) to update displayed dashboard media dynamically from a flow.</li>
          <li><strong>Custom Dashboard Designs</strong>: Use the <code>ui_template</code> node to embed custom HTML, CSS, JavaScript, Mustache templates, or server-side C# (requires the <strong>.NET SDK</strong> / <code>dotnet</code> on the host PC).</li>
        </ul>
      </section>

      <!-- 7. Files, Excel, SQL, Mail, Webhooks, IFTTT, MCP & AI -->
      <section class="chapter" id="integrations">
        <h2><span class="sec-num">07</span> Files, Excel, SQL, Email, Webhooks, IFTTT, MCP &amp; AI</h2>
        <div class="grid-2">
          <div class="info-card">
            <h4>Files (<code>file</code> / <code>file in</code>)</h4>
            <p>Supports <strong>full PC paths</strong> (Windows <code>C:\\...</code> or Linux/macOS <code>/...</code>), home paths (<code>~/...</code>), or relative paths (resolved inside <code>NodeSyntaX/data/</code>). Surrounding quotes are stripped automatically. Use dynamic typed inputs (<code>msg.</code>/<code>flow.</code>/<code>global.</code>/<code>env.</code>) or placeholders like <code>{{date}}</code>, <code>{{timestamp}}</code>, and <code>{{msg.topic}}</code>.</p>
          </div>
          <div class="info-card">
            <h4>Excel Generate &amp; Read (<code>excel out</code> / <code>excel in</code>)</h4>
            <p>Reads and writes <code>.xlsx</code> and <code>.csv</code> workbooks using the same flexible path resolver (full PC paths, <code>~/...</code>, or relative to <code>NodeSyntaX/data/</code>) or directly from incoming <code>Buffer</code> payloads. Write arrays of JSON objects straight into named worksheets.</p>
          </div>
          <div class="info-card">
            <h4>SQL Databases</h4>
            <p>Supports <strong>SQLite</strong>, <strong>MySQL</strong>, <strong>PostgreSQL</strong>, <strong>MSSQL</strong>, <strong>Oracle</strong>, and <strong>ODBC</strong> nodes. Always pass parameters via <code>msg.params</code> to prevent SQL injection. Relative SQLite database paths stay inside <code>NodeSyntaX/data/</code>.</p>
          </div>
          <div class="info-card">
            <h4>Email Send &amp; Receive</h4>
            <p>Configure SMTP (<code>email out</code>) for outbound alerts/attachments and IMAP/POP3 (<code>email in</code>) for polling incoming mail into flows. Override <code>msg.to</code>, <code>msg.topic</code> (subject), or <code>msg.payload</code> (body) dynamically.</p>
          </div>
          <div class="info-card">
            <h4>Webhooks &amp; IFTTT</h4>
            <p>Receive inbound HTTP automation triggers with <code>webhook in</code>, send signed outbound webhooks with <code>webhook out</code>, and call IFTTT Maker Webhooks with <code>ifttt out</code>.</p>
          </div>
          <div class="info-card">
            <h4>MCP &amp; AI Nodes</h4>
            <p>Expose or consume Model Context Protocol tools with <code>mcp server</code>, <code>mcp tool</code>, <code>mcp response</code>, and <code>mcp client</code>. Run AI workflows with <code>ai generate</code>, <code>ai agent</code>, <code>ai classify</code>, <code>ai extract</code>, <code>ai search</code>, and <code>ai embed</code>.</p>
          </div>
        </div>
      </section>

      <!-- 8. Industrial Protocols & Fieldbus Guide -->
      <section class="chapter" id="industrial">
        <h2><span class="sec-num">08</span> Industrial Protocols &amp; Fieldbus Guide</h2>
        <p>NodeSyntaX ships with <strong>35 industrial &amp; fieldbus nodes</strong>. TCP/UDP/PLC protocols marked <em>Built-in</em> work natively with zero extra installs. Hardware/serial/OPC UA drivers marked <em>Optional package</em> automatically load once installed in <code>NodeSyntaX/nodes</code>.</p>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Node(s)</th><th>Transport / Default Port</th><th>Driver</th><th>Key Tips</th></tr>
            </thead>
            <tbody>
              <tr><td><code>tcp in</code> / <code>tcp out</code></td><td>TCP socket</td><td>Built-in</td><td>Use newline, fixed-length, or raw Buffer framing.</td></tr>
              <tr><td><code>udp in</code> / <code>udp out</code></td><td>UDP datagram</td><td>Built-in</td><td>Matches broadcast or unicast device packets.</td></tr>
              <tr><td><code>modbus tcp</code></td><td>TCP <code>502</code></td><td>Built-in</td><td>0-based addressing (40001 → addr <code>0</code>). Max 125 read / 123 write regs.</td></tr>
              <tr><td><code>modbus rtu</code></td><td>Serial RS-485 or RTU-over-TCP</td><td><code>serialport</code> (serial) / Built-in (TCP)</td><td>Verify baud, parity, stop bits, and Slave Unit ID (1–247).</td></tr>
              <tr><td><code>slmp</code> / <code>mc protocol</code></td><td>TCP/UDP <code>5007</code> / <code>5000</code></td><td>Built-in</td><td>Mitsubishi 3E Binary/ASCII; match PLC network/PC numbers.</td></tr>
              <tr><td><code>fins</code></td><td>UDP/TCP <code>9600</code></td><td>Built-in</td><td>Omron PLC — ensure source/dest node numbers match PLC setup.</td></tr>
              <tr><td><code>s7</code></td><td>TCP <code>102</code></td><td>Built-in</td><td>Siemens S7-1200/1500: Rack 0, Slot 1; enable PUT/GET &amp; disable Optimized DB.</td></tr>
              <tr><td><code>ethernet ip</code> / <code>cip</code></td><td>TCP <code>44818</code></td><td>Built-in</td><td>Allen-Bradley ControlLogix/CompactLogix tag read/write (case-sensitive).</td></tr>
              <tr><td><code>coap</code> / <code>coap server</code></td><td>UDP <code>5683</code></td><td>Built-in</td><td>Lightweight IoT GET/POST/PUT/DELETE over <code>coap://</code>; live resource map on server.</td></tr>
              <tr><td><code>rest api</code></td><td>HTTP/HTTPS</td><td>Built-in</td><td>Dynamic URL, method, query params, auth, and headers via <code>msg.*</code>.</td></tr>
              <tr><td><code>canbus</code> / <code>canopen</code> / <code>* server</code></td><td>TCP SLCAN / SocketCAN</td><td>Built-in (SLCAN) / <code>socketcan</code></td><td>Standard 11-bit &amp; extended 29-bit IDs; CANopen SDO Object Dictionary on server.</td></tr>
              <tr><td><code>opcua client</code> / <code>opcua server</code></td><td>TCP <code>4840</code></td><td><code>node-opcua</code></td><td>Use <code>Basic256Sha256</code> for Sign/SignAndEncrypt; match DataType on writes.</td></tr>
              <tr><td><code>ethercat</code> / <code>ethercat server</code></td><td>Raw Ethernet</td><td><code>node-ethercat</code></td><td>Requires OS raw-socket permissions (Linux root / <code>CAP_NET_RAW</code>).</td></tr>
              <tr><td><code>profinet</code> / <code>profinet server</code></td><td>UDP <code>34964</code></td><td>Built-in UDP / <code>node-profinet</code></td><td>Built-in UDP listener + optional driver for full cyclic IO.</td></tr>
              <tr><td><code>profibus</code> / <code>profibus server</code></td><td>Serial RS-485</td><td><code>profibus</code> / <code>serialport</code></td><td>Match bus baud rate, station address, and RS-485 termination.</td></tr>
            </tbody>
          </table>
        </div>
        <div class="callout">
          <strong>Native Server Loopback Testing:</strong> Every native server node (<code>modbus tcp server</code>, <code>modbus rtu server</code>, <code>slmp server</code>, <code>mc protocol server</code>, <code>fins server</code>, <code>s7 server</code>, <code>ethernet ip server</code>, <code>cip server</code>, <code>coap server</code>, <code>canbus server</code>, <code>canopen server</code>) starts with zeroed/empty memory maps and speaks the exact same wire format as its matching client node. Wire an <code>inject</code> node into the server to seed values, and point the matching client node at <code>127.0.0.1</code> on an unprivileged port (e.g. <code>5020</code>, <code>1102</code>, <code>5683</code>) to test flows end-to-end with zero hardware.
        </div>
      </section>

      <!-- 9. Resources, AI Setup, Driver Installs & Troubleshooting -->
      <section class="chapter" id="resources">
        <h2><span class="sec-num">09</span> Resources, AI Setup, Driver Installs &amp; Troubleshooting</h2>

        <h3>Local Quick Start Checklist</h3>
        ${renderCodeBlock(
          'Run NodeSyntaX Locally (terminal in project root)',
          `npm install
# Create .env in the project root (copy from .env.example) and add GEMINI_API_KEY
npm run dev
# Open http://localhost:3000 in your browser and click Deploy to run flows`,
        )}

        <h3>Environment Variables (<code>.env</code> in project root)</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Variable</th><th>Required?</th><th>Purpose</th></tr></thead>
            <tbody>
              <tr><td><code>GEMINI_API_KEY</code></td><td>Required for AI</td><td>Powers AI Chat and all 6 AI nodes (<code>ai generate</code>, <code>ai agent</code>, <code>ai classify</code>, <code>ai extract</code>, <code>ai search</code>, <code>ai embed</code>). Restart <code>npm run dev</code> after saving.</td></tr>
              <tr><td><code>IFTTT_WEBHOOK_KEY</code></td><td>Optional</td><td>Default Maker Webhooks key for <code>ifttt out</code> (can also be set in node properties or <code>msg.key</code>).</td></tr>
              <tr><td><code>PORT</code></td><td>Optional</td><td>Override the local HTTP server port (default <code>3000</code>).</td></tr>
              <tr><td><code>APP_URL</code></td><td>Optional</td><td>Public base URL when hosted behind a reverse proxy or cloud service.</td></tr>
            </tbody>
          </table>
        </div>
        <div class="callout">
          <strong>How <code>.env</code> loads:</strong> <code>server.ts</code> imports <code>dotenv/config</code> at startup. The <code>.env</code> file is already listed in <code>.gitignore</code> so your keys are never committed to git.
        </div>

        <h3>Live Endpoint Prefixes (Call Your Flows)</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Node</th><th>Live URL Pattern</th><th>Notes</th></tr></thead>
            <tbody>
              <tr><td><code>http in</code></td><td><code>http://localhost:3000/http/&lt;path&gt;</code></td><td>Include the <code>/http</code> prefix. Wire to <code>http response</code> (15s timeout).</td></tr>
              <tr><td><code>webhook in</code></td><td><code>http://localhost:3000/webhook/&lt;path&gt;</code></td><td>Supports optional HMAC-SHA256 verification against raw body.</td></tr>
              <tr><td><code>mcp server</code></td><td><code>http://localhost:3000/mcp/&lt;path&gt;</code></td><td>Streamable HTTP JSON-RPC 2.0 endpoint for MCP tools/clients.</td></tr>
              <tr><td><code>websocket in/out</code></td><td><code>ws://localhost:3000/ws/flow/&lt;path&gt;</code></td><td>Live bidirectional flow WebSocket path.</td></tr>
              <tr><td>Media Library</td><td><code>http://localhost:3000/api/media/&lt;file&gt;</code></td><td>25 MB max per upload; stored in <code>NodeSyntaX/data/media/</code>.</td></tr>
            </tbody>
          </table>
        </div>

        <h3>Built-In Nodes vs. Optional Driver Packages</h3>
        <div class="callout">
          <strong>For 100+ nodes, no extra packages are needed.</strong> Running the main <code>npm install</code> once in the project root (on <strong>Node.js 22+</strong>, which includes built-in <code>node:sqlite</code>) enables all common, function, parser, dashboard, file, AI, MCP, webhook, IFTTT, Excel, Email, SQLite, MySQL, PostgreSQL, MSSQL, MQTT, HTTP/WebSocket, TCP/UDP, Modbus TCP/RTU-over-TCP, SLMP, MC Protocol, FINS, S7, EtherNet/IP, CIP, CoAP, REST API, and TCP SLCAN client <em>and server</em> nodes.
        </div>
        <p>The packages below are <strong>regular Node.js npm driver packages</strong> (not Node-RED packages). Only install the ones for the specific hardware or database nodes you actually use.</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Node(s)</th><th>Extra Install Required?</th><th>Package / Runtime</th><th>Extra OS Requirement</th></tr></thead>
            <tbody>
              <tr><td>Core, Function, Logic, Parser, Dashboard, File, AI, MCP, Webhook, IFTTT, Excel, Email</td><td><span class="badge ok">NO</span></td><td>Bundled in root <code>package.json</code></td><td>None</td></tr>
              <tr><td>SQLite, MySQL, PostgreSQL, MSSQL</td><td><span class="badge ok">NO</span></td><td><code>node:sqlite</code> (Node 22+), <code>mysql2</code>, <code>pg</code>, <code>mssql</code></td><td>Node.js 22+ for SQLite</td></tr>
              <tr><td>MQTT, HTTP, WS, TCP/UDP, Modbus TCP/RTU-over-TCP, SLMP, MC Protocol, FINS, S7, EtherNet/IP, CIP, CoAP, REST API, CAN SLCAN (clients &amp; servers)</td><td><span class="badge ok">NO</span></td><td>Built-in native protocol codecs</td><td>Network access to device</td></tr>
              <tr><td><code>opcua client</code> / <code>opcua server</code></td><td><span class="badge">OPTIONAL</span></td><td><code>node-opcua</code></td><td>None</td></tr>
              <tr><td><code>modbus rtu</code> / <code>modbus rtu server</code> (direct serial / RS-485)</td><td><span class="badge">OPTIONAL</span></td><td><code>serialport</code></td><td>USB-to-RS485 / COM port access</td></tr>
              <tr><td><code>canbus</code> / <code>canopen</code> / servers (SocketCAN mode)</td><td><span class="badge">OPTIONAL</span></td><td><code>socketcan</code></td><td>Linux SocketCAN interface (e.g. <code>can0</code>)</td></tr>
              <tr><td><code>profibus</code> / <code>profinet</code> / <code>ethercat</code> (clients &amp; servers)</td><td><span class="badge">OPTIONAL</span></td><td><code>profibus</code>, <code>node-profinet</code>, <code>node-ethercat</code></td><td>EtherCAT requires raw-socket privileges (Linux root / <code>CAP_NET_RAW</code>)</td></tr>
              <tr><td><code>oracle</code></td><td><span class="badge">OPTIONAL</span></td><td><code>oracledb</code></td><td>None (thin mode pure JS)</td></tr>
              <tr><td><code>odbc</code></td><td><span class="badge">OPTIONAL</span></td><td><code>odbc</code></td><td>OS ODBC driver (<code>unixODBC</code> on Linux / ODBC Driver Manager on Windows)</td></tr>
              <tr><td><code>script</code> / <code>powershell</code> / C# <code>ui_template</code></td><td><span class="badge">HOST TOOL</span></td><td>Not an npm package</td><td>Install matching host runtime on <code>PATH</code> (Python, Bash, gcc/g++, PowerShell, or <code>.NET SDK</code>)</td></tr>
            </tbody>
          </table>
        </div>

        <h3>How to Install Optional Drivers (Step-by-Step)</h3>
        <ol class="bullet-list">
          <li>Open a terminal on the machine running NodeSyntaX and navigate to the <code>NodeSyntaX/nodes</code> folder (created automatically on first server start).</li>
          <li>Install only the npm driver package(s) you need using the commands below.</li>
          <li>Click <strong>Restart</strong> in the NodeSyntaX secondary toolbar (or restart <code>npm run dev</code>) so the runtime detects the newly installed driver automatically.</li>
        </ol>
        ${renderCodeBlock(
          'Install Optional Drivers Inside NodeSyntaX/nodes',
          `cd NodeSyntaX/nodes

# OPC UA Client & Server
npm install node-opcua

# Serial RS-485 / Modbus RTU
npm install serialport

# Linux SocketCAN (CANbus & CANopen)
npm install socketcan

# PROFIBUS / PROFINET / EtherCAT
npm install profibus node-profinet node-ethercat

# Oracle & ODBC Database Drivers
npm install oracledb odbc`,
        )}
        <p class="muted" style="font-size:12px;"><strong>Tip:</strong> For <strong>Oracle</strong> and <strong>ODBC</strong>, you can also check installed packages or manage dependencies from the <strong>Packages</strong> manager in the NodeSyntaX top header.</p>

        <h3>Common Field Error Decoder</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Error / Symptom</th><th>Cause &amp; Fix</th></tr></thead>
            <tbody>
              <tr><td><code>GEMINI_API_KEY not configured</code></td><td>Create <code>.env</code> in the project root with <code>GEMINI_API_KEY="your_key"</code> and restart <code>npm run dev</code>.</td></tr>
              <tr><td><code>IFTTT Webhook Key required</code></td><td>Set Key in the <code>ifttt out</code> node, pass <code>msg.key</code>, or add <code>IFTTT_WEBHOOK_KEY</code> to <code>.env</code>.</td></tr>
              <tr><td><code>Oracle / ODBC driver missing</code></td><td>Install <code>oracledb</code> or <code>odbc</code> in <code>NodeSyntaX/nodes</code> (or Packages) and click Restart.</td></tr>
              <tr><td><code>Script runtime not installed</code></td><td>Ensure the language runtime (e.g. <code>python3</code>, <code>pwsh</code>, <code>gcc</code>, <code>dotnet</code>) is installed and on <code>PATH</code>.</td></tr>
              <tr><td><code>HTTP / Webhook 404</code></td><td>Verify you included <code>/http/</code>, <code>/webhook/</code>, or <code>/mcp/</code> prefix and clicked <strong>Deploy</strong>.</td></tr>
              <tr><td><code>Modbus 0x01 / 0x02</code></td><td>Illegal function or register address. Subtract 1 for 0-based addressing (e.g. 40001 → <code>0</code>).</td></tr>
              <tr><td><code>Modbus 0x03</code></td><td>Illegal data value or register count out of range (max 125 regs read, 123 write).</td></tr>
              <tr><td><code>S7 PUT/GET refused</code></td><td>In TIA Portal: enable <strong>Permit access with PUT/GET</strong> and disable <strong>Optimized block access</strong> on target DBs.</td></tr>
              <tr><td><code>OPC UA BadTypeMismatch</code></td><td>Payload JS type doesn't match the server node's DataType (Int16, Float, Boolean, String).</td></tr>
              <tr><td><code>OPC UA SecurityPolicy error</code></td><td>Only use <code>None</code> security policy with <code>None</code> mode; use <code>Basic256Sha256</code> for Sign / SignAndEncrypt.</td></tr>
              <tr><td><code>FINS handshake failed</code></td><td>Verify Omron PLC node address and port <code>9600</code> (UDP or TCP).</td></tr>
              <tr><td><code>CIP 0x04 / 0x13</code></td><td>Tag not found or insufficient data. Double-check exact controller-scope tag spelling &amp; type.</td></tr>
              <tr><td><code>ENOENT (file / excel)</code></td><td>File path not found on server PC. Relative paths start inside <code>NodeSyntaX/data/</code>.</td></tr>
              <tr><td><code>EADDRINUSE / EACCES</code></td><td>Port already in use or privileged (&lt;1024). Pick a free port (e.g. 4840, 18830) or set <code>PORT=3001</code> in <code>.env</code>.</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 10. Packages & Import / Export -->
      <section class="chapter" id="packages-io">
        <h2><span class="sec-num">10</span> NPM Packages &amp; Import / Export</h2>
        <ul class="bullet-list">
          <li><strong>Packages Manager</strong>: Click <strong>Packages</strong> in the header to search npm for Node-RED packages, install them into the runtime, and inspect load status. Installed nodes automatically appear in the palette with an <code>NPM</code> badge and auto-generated sample input/output help docs.</li>
          <li><strong>Import / Export</strong>: Use <code>Ctrl+I</code> or <code>Ctrl+E</code> (or header <strong>Import / Export</strong>) to export active tabs or selected nodes as standard Node-RED-compatible JSON, or paste/upload JSON files to restore flows.</li>
        </ul>
        <h3>Currently Installed NPM Packages (${packages.length})</h3>
        ${installedPkgsHtml}
      </section>

      <!-- 11. Dynamic Node Reference -->
      <section class="chapter" id="nodes">
        <h2><span class="sec-num">11</span> Complete Node Reference (${sortedPalette.length} nodes)</h2>
        <p>Every built-in and installed npm package node is listed below. Click any node to expand its full overview, ports, copyable Sample Input/Output code, properties with <code>eg: (...)</code> hints, troubleshooting fixes, setup resources, and tips.</p>
        <div class="node-toolbar">
          <div class="filter-group">
            <button type="button" class="btn active" data-src-filter="all">ALL (${sortedPalette.length})</button>
            <button type="button" class="btn" data-src-filter="builtin">BUILT-IN (${builtinCount})</button>
            <button type="button" class="btn" data-src-filter="npm">NPM (${npmCount})</button>
            <select id="catSelect" class="cat-select" aria-label="Filter by category">
              <option value="all">ALL CATEGORIES</option>
              ${categoryOptions}
            </select>
          </div>
          <div class="filter-group">
            <span id="visibleCount" class="muted" style="font-size:12px;">Showing ${sortedPalette.length}</span>
            <button type="button" class="btn" id="expandAllBtn">Expand All</button>
            <button type="button" class="btn" id="collapseAllBtn">Collapse All</button>
          </div>
        </div>
        <div id="nodesList">
          ${nodeCardsHtml}
        </div>
        <div id="emptyNodes" class="empty-msg">No nodes match your current search or filter.</div>
      </section>
    </main>
  </div>

  <script>
    (function () {
      var root = document.documentElement;
      var themeBtn = document.getElementById('themeToggle');
      function applyTheme(t) {
        root.setAttribute('data-theme', t);
        if (themeBtn) themeBtn.textContent = t === 'light' ? 'Dark Mode' : 'Light Mode';
        try { localStorage.setItem('fc-manual-theme', t); } catch (e) {}
      }
      try {
        var saved = localStorage.getItem('fc-manual-theme');
        if (saved === 'light' || saved === 'dark') applyTheme(saved);
      } catch (e) {}
      if (themeBtn) {
        themeBtn.addEventListener('click', function () {
          applyTheme(root.getAttribute('data-theme') === 'light' ? 'dark' : 'light');
        });
      }

      var downloadBtn = document.getElementById('downloadBtn');
      if (downloadBtn) {
        downloadBtn.addEventListener('click', function () {
          function triggerSave(htmlText) {
            var blob = new Blob([htmlText], { type: 'text/html;charset=utf-8' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = 'NodeSyntaX-Reference-Manual.html';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
          }
          if (location.protocol === 'http:' || location.protocol === 'https:') {
            fetch(location.href, { cache: 'no-store' })
              .then(function (r) { return r.ok ? r.text() : Promise.reject(new Error('fetch failed')); })
              .then(triggerSave)
              .catch(function () {
                triggerSave('<!doctype html>\\n' + document.documentElement.outerHTML);
              });
          } else {
            triggerSave('<!doctype html>\\n' + document.documentElement.outerHTML);
          }
        });
      }

      // Copy buttons with offline file:// fallback
      document.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-copy]');
        if (!btn) return;
        var box = btn.closest('.code-box');
        var code = box ? box.querySelector('pre code') : null;
        if (!code) return;
        var text = code.textContent || '';
        function done() {
          var prev = btn.textContent;
          btn.textContent = 'Copied!';
          setTimeout(function () { btn.textContent = prev; }, 1200);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done).catch(function () {
            var ta = document.createElement('textarea');
            ta.value = text;
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); } catch (err) {}
            document.body.removeChild(ta);
            done();
          });
        } else {
          var ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); } catch (err) {}
          document.body.removeChild(ta);
          done();
        }
      });

      // Live search & filters
      var searchInput = document.getElementById('searchInput');
      var catSelect = document.getElementById('catSelect');
      var srcBtns = document.querySelectorAll('[data-src-filter]');
      var cards = Array.prototype.slice.call(document.querySelectorAll('[data-node]'));
      var visibleCount = document.getElementById('visibleCount');
      var emptyMsg = document.getElementById('emptyNodes');
      var activeSrc = 'all';

      function filterNodes() {
        var q = (searchInput && searchInput.value ? searchInput.value : '').trim().toLowerCase();
        var cat = catSelect ? catSelect.value : 'all';
        var shown = 0;
        cards.forEach(function (card) {
          var s = card.getAttribute('data-search') || '';
          var src = card.getAttribute('data-source') || 'builtin';
          var c = card.getAttribute('data-category') || '';
          var matchSrc = activeSrc === 'all' || src === activeSrc;
          var matchCat = cat === 'all' || c === cat;
          var matchQ = !q || s.indexOf(q) !== -1;
          var show = matchSrc && matchCat && matchQ;
          card.style.display = show ? '' : 'none';
          if (show) shown++;
        });
        if (visibleCount) visibleCount.textContent = 'Showing ' + shown;
        if (emptyMsg) emptyMsg.style.display = shown === 0 ? 'block' : 'none';
      }

      if (searchInput) {
        searchInput.addEventListener('input', function () {
          filterNodes();
          var q = searchInput.value.trim();
          if (q && window.scrollY < 400) {
            var nodesSec = document.getElementById('nodes');
            if (nodesSec && document.querySelectorAll('[data-node][style=""]').length > 0) {
              // Keep user in control without jarring jump
            }
          }
        });
      }
      if (catSelect) catSelect.addEventListener('change', filterNodes);
      srcBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          activeSrc = btn.getAttribute('data-src-filter') || 'all';
          srcBtns.forEach(function (b) { b.classList.remove('active'); });
          btn.classList.add('active');
          filterNodes();
        });
      });

      document.querySelectorAll('[data-cat-jump]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var c = btn.getAttribute('data-cat-jump') || 'all';
          if (catSelect) catSelect.value = c;
          activeSrc = 'all';
          srcBtns.forEach(function (b) {
            b.classList.toggle('active', b.getAttribute('data-src-filter') === 'all');
          });
          filterNodes();
          var el = document.getElementById('nodes');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        });
      });

      var expandAllBtn = document.getElementById('expandAllBtn');
      var collapseAllBtn = document.getElementById('collapseAllBtn');
      if (expandAllBtn) {
        expandAllBtn.addEventListener('click', function () {
          cards.forEach(function (c) { if (c.style.display !== 'none') c.open = true; });
        });
      }
      if (collapseAllBtn) {
        collapseAllBtn.addEventListener('click', function () {
          cards.forEach(function (c) { c.open = false; });
        });
      }

      // Active TOC highlight on scroll
      var navLinks = Array.prototype.slice.call(document.querySelectorAll('#tocNav .nav-link'));
      var sections = navLinks.map(function (a) {
        return document.querySelector(a.getAttribute('href'));
      }).filter(Boolean);
      window.addEventListener('scroll', function () {
        var pos = window.scrollY + 120;
        var current = sections[0];
        sections.forEach(function (sec) {
          if (sec.offsetTop <= pos) current = sec;
        });
        if (current) {
          navLinks.forEach(function (a) {
            a.classList.toggle('active', a.getAttribute('href') === '#' + current.id);
          });
        }
      }, { passive: true });
    })();
  <\/script>
</body>
</html>`;
}

export function downloadReferenceManual(options: ReferenceManualOptions): void {
  const html = generateReferenceManualHtml(options);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'NodeSyntaX-Reference-Manual.html';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
