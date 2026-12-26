import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Cpu,
  ExternalLink,
  Info,
  Lightbulb,
  Network,
  Package,
  Search,
  Sliders,
  Wrench,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { NODE_HELP_DOCS, type NodeHelpEntry } from '../data/nodeHelp';
import type { FlowNode, NodeDefinition, NodeFieldDef } from '../types/flow';
import { getNodeStyle } from '../utils/nodeColors';
import { NodeIcon } from './NodeIcon';

interface NodeHelpPanelProps {
  node?: FlowNode;
  def?: NodeDefinition;
  compact?: boolean;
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
    case 'changeRules':
      return 'rules[]';
    default:
      return f.type;
  }
}

function formatDefault(val: unknown, type: string): string | null {
  if (type === 'password') return null;
  if (val === undefined || val === null || val === '') return null;
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'string') return val.length > 24 ? `${val.slice(0, 22)}…` : val;
  return null;
}

function guessSampleValue(name: string, typeHint?: string): unknown {
  const n = name.toLowerCase();
  const t = (typeHint || '').toLowerCase();
  if (t.includes('bool')) return true;
  if (t.includes('num') || t.includes('int') || t.includes('float')) return 24.5;
  if (t.includes('buffer')) return '<Buffer 89 50 4e 47 ...>';
  if (t.includes('array')) {
    if (n.includes('row') || n === 'payload') return [{ id: 1, value: 24.5 }, { id: 2, value: 25.1 }];
    if (n.includes('param')) return [101, 'online'];
    return ['item1', 'item2'];
  }
  if (t.includes('object')) {
    if (n.includes('error')) return { message: 'Connection failed', code: 'ECONNREFUSED' };
    return { status: 'ok', value: 24.5 };
  }
  if (n.includes('topic')) return 'sensors/room1/temp';
  if (n.includes('url') || n.includes('src')) return 'https://example.com/data';
  if (n.includes('email') || n === 'to' || n === 'from') return 'ops@example.com';
  if (n.includes('file')) return 'data/report.xlsx';
  if (n.includes('sheet')) return 'Sheet1';
  if (n.includes('query') || n.includes('sql')) return 'SELECT * FROM logs LIMIT 10';
  if (n.includes('id')) return 'node-123';
  if (n.includes('time') || n.includes('date')) return new Date().toISOString();
  if (n === 'payload') return 'hello world';
  return 'example_value';
}

function buildSampleInputCode(typeKey: string, def?: NodeDefinition, doc?: NodeHelpEntry): string {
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

  // Auto-generate from fields (great for npm packages & nodes without custom docs!)
  const fields = (def?.fields || []).filter(
    (f) => f.key !== 'name' && f.key !== 'info' && f.type !== 'password',
  );
  if (fields.length > 0 && (def?.inputs ?? 0) > 0) {
    const sample: Record<string, unknown> = {
      topic: `${typeKey.replace(/\s+/g, '/')}/input`,
      payload: fields.some((f) => f.key.includes('sql') || f.key.includes('query'))
        ? 'SELECT 1'
        : { value: 42, status: 'ok' },
    };
    const firstKey = fields[0].key;
    if (firstKey && !(firstKey in sample) && fields[0].type !== 'code' && fields[0].type !== 'boolean') {
      sample[firstKey] = def?.defaultProps?.[firstKey] ?? guessSampleValue(firstKey, fields[0].type);
    }
    return `// Sample input msg${def?.packageName ? ` (${def.packageName})` : ''}\nconst msg = ${JSON.stringify(sample, null, 2)};\nreturn msg;`;
  }

  return `// Standard input message\nconst msg = {\n  topic: "${typeKey}",\n  payload: "example data"\n};\nreturn msg;`;
}

function buildSampleOutputCode(typeKey: string, def?: NodeDefinition, doc?: NodeHelpEntry): string {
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
    return `// Example output msg from "${typeKey}"\n${JSON.stringify(sample, null, 2)}`;
  }

  return `// Sample output msg${def?.packageName ? ` (${def.packageName})` : ''}\n${JSON.stringify(
    {
      _msgid: 'a1b2c3d4e5f6',
      topic: `${typeKey.replace(/\s+/g, '/')}/output`,
      payload: { ok: true, result: 'processed' },
    },
    null,
    2,
  )}`;
}

const SYSTEM_GLOBALS_REF = [
  { path: 'rtc.iso', desc: 'UTC ISO timestamp (eg: 2026-12-23T08:22:59.000Z)' },
  { path: 'rtc.date', desc: 'UTC date (YYYY-MM-DD)' },
  { path: 'rtc.time', desc: 'UTC time (HH:MM:SS)' },
  { path: 'rtc.localDate', desc: 'Server local date' },
  { path: 'rtc.localTime', desc: 'Server local time' },
  { path: 'rtc.timestamp', desc: 'Unix epoch in milliseconds' },
  { path: 'rtc.unix', desc: 'Unix epoch in seconds' },
  { path: 'rtc.year', desc: '4-digit year' },
  { path: 'rtc.month', desc: 'Month number (1-12)' },
  { path: 'rtc.day', desc: 'Day of month (1-31)' },
  { path: 'rtc.dayOfWeek', desc: 'Day index (0=Sun .. 6=Sat)' },
  { path: 'rtc.weekday', desc: 'Day name (Monday..Sunday)' },
  { path: 'rtc.hour', desc: 'Hour (0-23)' },
  { path: 'rtc.minute', desc: 'Minute (0-59)' },
  { path: 'rtc.second', desc: 'Second (0-59)' },
  { path: 'rtc.ms', desc: 'Millisecond (0-999)' },
  { path: 'rtc.timezone', desc: 'IANA server timezone' },
  { path: 'system.hostname', desc: 'Host machine name' },
  { path: 'system.platform', desc: 'OS platform (linux / win32 / darwin)' },
  { path: 'system.arch', desc: 'CPU architecture (x64 / arm64)' },
  { path: 'system.cpuCount', desc: 'Logical CPU cores count' },
  { path: 'system.cpuModel', desc: 'CPU model name' },
  { path: 'system.loadAvg', desc: '1m / 5m / 15m load averages' },
  { path: 'system.memUsagePct', desc: 'RAM usage percentage (0-100)' },
  { path: 'system.freeMemMB', desc: 'Free memory in MB' },
  { path: 'system.usedMemMB', desc: 'Used memory in MB' },
  { path: 'system.totalMemMB', desc: 'Total memory in MB' },
  { path: 'system.processMemMB', desc: 'NodeSyntaX server RSS memory in MB' },
  { path: 'system.uptimeHuman', desc: 'Human-readable OS uptime' },
  { path: 'system.nodeVersion', desc: 'Node.js runtime version' },
  { path: 'system.networkInterfaces', desc: 'IPv4/IPv6 addresses per interface' },
  { path: 'app.name', desc: 'Runtime app name (NodeSyntaX)' },
  { path: 'app.running', desc: 'True when flow runtime is running' },
  { path: 'app.deployedAt', desc: 'ISO timestamp of last deploy' },
  { path: 'app.flowCount', desc: 'Total active flow tabs' },
  { path: 'app.nodeCount', desc: 'Total deployed active nodes' },
  { path: 'app.activeTimers', desc: 'Active repeat Inject timers' },
  { path: 'app.npmPackageCount', desc: 'Installed npm packages count' },
  { path: 'app.httpEndpointCount', desc: 'Registered HTTP In endpoints' },
  { path: 'app.mqttTopicCount', desc: 'Active MQTT topic subscriptions' },
  { path: 'app.fileCount', desc: 'Files in NodeSyntaX/data/' },
];

const STANDARD_PORTS_REF = [
  { proto: 'Modbus TCP', port: '502 / TCP', note: 'Unit ID 1 typical' },
  { proto: 'SLMP / MC Protocol', port: '5007 / 5000', note: 'Mitsubishi 3E Binary/ASCII' },
  { proto: 'Omron FINS', port: '9600 / UDP|TCP', note: 'Check PLC node address' },
  { proto: 'Siemens S7', port: '102 / TCP', note: 'Rack 0, Slot 1 (S7-1200/1500)' },
  { proto: 'EtherNet/IP · CIP', port: '44818 / TCP', note: 'Allen-Bradley tag read/write' },
  { proto: 'OPC UA', port: '4840 / TCP', note: 'opc.tcp://<host>:4840' },
  { proto: 'CoAP', port: '5683 / UDP', note: 'coap://<host>:5683/path' },
  { proto: 'PROFINET IO', port: '34964 / UDP', note: 'RPC / device DCP' },
  { proto: 'MQTT / MQTTS', port: '1883 / 8883', note: 'Broker TCP / TLS' },
  { proto: 'MySQL / MariaDB', port: '3306 / TCP', note: 'Parameterized msg.params' },
  { proto: 'PostgreSQL', port: '5432 / TCP', note: 'Use $1, $2 placeholders' },
  { proto: 'MSSQL', port: '1433 / TCP', note: 'SQL Server TCP/IP enabled' },
  { proto: 'Oracle', port: '1521 / TCP', note: 'Service name / connectString' },
];

const DRIVER_INSTALLS_REF = [
  { label: 'OPC UA (Client & Server)', cmd: 'cd NodeSyntaX/nodes && npm install node-opcua' },
  { label: 'Serial (Modbus RTU / RS-485)', cmd: 'cd NodeSyntaX/nodes && npm install serialport' },
  { label: 'SocketCAN (Linux CAN / CANopen)', cmd: 'cd NodeSyntaX/nodes && npm install socketcan' },
  { label: 'PROFIBUS (RS-485)', cmd: 'cd NodeSyntaX/nodes && npm install profibus' },
  { label: 'PROFINET IO', cmd: 'cd NodeSyntaX/nodes && npm install node-profinet' },
  { label: 'EtherCAT Master', cmd: 'cd NodeSyntaX/nodes && npm install node-ethercat' },
  { label: 'Oracle Database', cmd: 'cd NodeSyntaX/nodes && npm install oracledb' },
  { label: 'ODBC Databases', cmd: 'cd NodeSyntaX/nodes && npm install odbc' },
];

const ENV_VARS_REF = [
  { name: 'GEMINI_API_KEY', req: 'Required for AI', note: 'AI Chat & all 6 AI nodes. Put in root .env for local testing.' },
  { name: 'IFTTT_WEBHOOK_KEY', req: 'Optional', note: 'Default Maker key for "ifttt out" node (or set on node / msg.key).' },
  { name: 'PORT', req: 'Optional', note: 'Local server HTTP port (defaults to 3000).' },
];

const ENDPOINTS_REF = [
  { label: 'HTTP In node', path: '/http/<path>', note: 'Matches configured method & path' },
  { label: 'Webhook In node', path: '/webhook/<path>', note: 'Inbound HTTP + optional HMAC-SHA256' },
  { label: 'MCP Server node', path: '/mcp/<path>', note: 'Streamable HTTP JSON-RPC 2.0' },
  { label: 'WebSocket Flow', path: '/ws/flow/<path>', note: 'Live bidirectional flow socket' },
  { label: 'Media Library', path: '/api/media/<file>', note: 'Max 25 MB (img/gif/video/audio/svg/pdf)' },
];

const ERROR_DECODER_REF = [
  { code: 'GEMINI_API_KEY missing', fix: 'For local testing, create a .env file in the project root with GEMINI_API_KEY="your_key" and restart npm run dev.' },
  { code: 'IFTTT Webhook Key required', fix: 'Set Key on the node, pass msg.key, or set IFTTT_WEBHOOK_KEY in root .env.' },
  { code: 'Oracle / ODBC driver missing', fix: 'Install "oracledb" or "odbc" in NodeSyntaX/nodes (or Packages) and click Restart.' },
  { code: 'Script runtime not installed', fix: 'Install Python, Node.js, Bash, gcc/g++, PowerShell, or .NET SDK (C# ui_template) on the server host.' },
  { code: 'HTTP / Webhook 404', fix: 'Include the prefix: call /http/<path>, /webhook/<path>, or /mcp/<path> — and click Deploy first.' },
  { code: 'Modbus 0x01 / 0x02', fix: 'Illegal function or address. Remember 0-based addressing (40001 -> addr 0).' },
  { code: 'Modbus 0x03', fix: 'Illegal data value or count out of range (max 125 regs read, 123 write).' },
  { code: 'S7 PUT/GET refused', fix: 'Enable "Permit access with PUT/GET" & disable "Optimized block access" in TIA Portal.' },
  { code: 'OPC UA BadTypeMismatch', fix: 'Match payload type to node DataType (Int16/Float/Boolean). Check server node attributes.' },
  { code: 'OPC UA SecurityPolicy', fix: 'Use Basic256Sha256 for Sign/SignAndEncrypt; None only allows securityMode None.' },
  { code: 'FINS handshake failed', fix: 'Match source/dest node numbers in Omron PLC settings or use UDP/TCP port 9600.' },
  { code: 'CIP 0x04 / 0x13', fix: 'Tag path not found or insufficient data. Check Controller-scope tag spelling & casing.' },
  { code: 'ENOENT (file / excel)', fix: 'Check path exists on server machine. Relative paths resolve inside NodeSyntaX/data/.' },
  { code: 'EADDRINUSE / EACCES', fix: 'Port in use or privileged (<1024). Free the port or set PORT=3001 in root .env.' },
];

const AI_ENV_SNIPPET = 'GEMINI_API_KEY="your_actual_gemini_api_key_here"';

function isShellCmd(text: string): boolean {
  const t = text.trim();
  return t.startsWith('cd ') || t.startsWith('npm ') || t.startsWith('sudo ') || t.startsWith('npx ');
}

export function NodeHelpPanel({ node, def, compact = false }: NodeHelpPanelProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showGlobals, setShowGlobals] = useState(false);

  const typeKey = node?.type || def?.type || '';
  const doc = NODE_HELP_DOCS[typeKey];
  const style = getNodeStyle(typeKey, def);
  const isNpm = def?.source === 'npm';

  const summary =
    doc?.summary ||
    def?.help ||
    (isNpm
      ? `Node-RED npm package node from "${def?.packageName || typeKey}". Configure its properties below or override settings dynamically via incoming msg properties.`
      : 'No additional documentation available for this node.');

  const inputsCount = def?.inputs ?? 0;
  const outputsCount = def?.outputs ?? 0;

  const sampleInputCode = useMemo(
    () => buildSampleInputCode(typeKey, def, doc),
    [typeKey, def, doc],
  );
  const sampleOutputCode = useMemo(
    () => buildSampleOutputCode(typeKey, def, doc),
    [typeKey, def, doc],
  );

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
  };

  const showGlobalsHint =
    !compact ||
    typeKey === 'function' ||
    typeKey === 'script' ||
    typeKey === 'powershell' ||
    typeKey === 'template' ||
    typeKey === 'change';

  return (
    <div className="space-y-3 text-[11.5px] leading-relaxed text-[var(--wf-text-muted)]">
      {/* Node-RED style node header card */}
      {!compact && (def || node) && (
        <div className="rounded-[2px] border border-[var(--wf-border)] overflow-hidden bg-[var(--wf-surface)]">
          <div
            className="px-2.5 py-2 flex items-center gap-2 border-b border-black/15"
            style={{ background: style.headerBg, color: style.headerText }}
          >
            <NodeIcon name={def?.icon || 'box'} className="w-4 h-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[12px] font-semibold uppercase tracking-wide truncate">
                  {def?.paletteLabel || typeKey}
                </span>
                {isNpm && (
                  <span className="px-1 py-0.2 rounded-[2px] text-[8.5px] font-mono bg-black/25 uppercase">
                    npm
                  </span>
                )}
              </div>
              <div className="text-[9.5px] font-mono opacity-80 truncate">{typeKey}</div>
            </div>
          </div>
          <div className="px-2.5 py-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-[var(--wf-text-subtle)] bg-[var(--wf-surface-subtle)]">
            {def?.category && (
              <span>
                Category: <strong className="text-[var(--wf-text)] uppercase">{def.category}</strong>
              </span>
            )}
            <span>
              Ports: <strong className="text-[var(--wf-text)]">{inputsCount} in / {outputsCount} out</strong>
            </span>
            {def?.packageName && (
              <span className="inline-flex items-center gap-1 text-[var(--wf-terminal)]">
                <Package className="w-3 h-3" />
                {def.packageName}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Overview / Summary */}
      <section className="space-y-1">
        <h4 className="flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--wf-text-subtle)] border-b border-[var(--wf-border)] pb-1">
          <Info className="w-3 h-3" />
          <span>Overview</span>
        </h4>
        <p className="text-[11.5px] text-[var(--wf-text)] pt-0.5">{summary}</p>
        {isNpm && (
          <p className="text-[10.5px] text-[var(--wf-terminal)] bg-[var(--wf-surface-subtle)] border border-[var(--wf-border)] rounded-[2px] px-2 py-1">
            Installed npm package: <strong>{def?.packageName}</strong>. All discovered settings are listed under Properties below.
          </p>
        )}
      </section>

      {/* Details */}
      {doc?.details && doc.details.length > 0 && (
        <section className="space-y-1">
          <h4 className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--wf-text-subtle)] border-b border-[var(--wf-border)] pb-1">
            Details
          </h4>
          <ul className="space-y-1 pl-4 list-disc text-[11px] text-[var(--wf-text-muted)] pt-0.5">
            {doc.details.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Inputs + Sample Input Code */}
      {((doc?.inputs && doc.inputs.length > 0) || inputsCount > 0) && (
        <section className="space-y-1.5">
          <h4 className="flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--wf-text-subtle)] border-b border-[var(--wf-border)] pb-1">
            <ArrowDownRight className="w-3 h-3" />
            <span>Inputs &amp; Sample Code</span>
          </h4>
          {doc?.inputs && doc.inputs.length > 0 ? (
            <dl className="divide-y divide-[var(--wf-border)] rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)]">
              {doc.inputs.map((inp) => (
                <div key={inp.name} className="p-2 space-y-0.5">
                  <dt className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                    <span className="text-[var(--wf-terminal)] font-semibold">
                      {inp.name.startsWith('msg.') ? inp.name : `msg.${inp.name}`}
                    </span>
                    {inp.type && (
                      <span className="text-[9.5px] px-1 py-0.2 rounded-[1px] bg-[var(--wf-surface-subtle)] border border-[var(--wf-border)] text-[var(--wf-text-subtle)]">
                        {inp.type}
                      </span>
                    )}
                  </dt>
                  <dd className="text-[11px] text-[var(--wf-text-muted)]">{inp.description}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-[11px] text-[var(--wf-text-subtle)] italic">
              Accepts standard flow messages (<code>msg.payload</code>, <code>msg.topic</code>).
            </p>
          )}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-[var(--wf-text-subtle)]">
              <span className="inline-flex items-center gap-1 font-mono">
                <Code2 className="w-3 h-3" /> Input Syntax Example
              </span>
              <button
                type="button"
                onClick={() => copyText('sample-in', sampleInputCode)}
                className="flex items-center gap-1 hover:text-[var(--wf-terminal)] transition-colors"
              >
                {copiedKey === 'sample-in' ? (
                  <Check className="w-3 h-3 text-[var(--wf-terminal)]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copiedKey === 'sample-in' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="p-2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] font-mono text-[10px] leading-snug text-[var(--wf-text)] overflow-x-auto whitespace-pre-wrap">
              {sampleInputCode}
            </pre>
          </div>
        </section>
      )}

      {/* Outputs + Sample Output Code */}
      {((doc?.outputs && doc.outputs.length > 0) || outputsCount > 0) && (
        <section className="space-y-1.5">
          <h4 className="flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--wf-text-subtle)] border-b border-[var(--wf-border)] pb-1">
            <ArrowUpRight className="w-3 h-3" />
            <span>Outputs &amp; Sample Code</span>
          </h4>
          {doc?.outputs && doc.outputs.length > 0 ? (
            <dl className="divide-y divide-[var(--wf-border)] rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)]">
              {doc.outputs.map((out, idx) => (
                <div key={`${out.name}_${idx}`} className="p-2 space-y-0.5">
                  <dt className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                    <span className="text-[var(--wf-terminal)] font-semibold">
                      {out.name.startsWith('output') || out.name.startsWith('msg.')
                        ? out.name
                        : `msg.${out.name}`}
                    </span>
                    {out.type && (
                      <span className="text-[9.5px] px-1 py-0.2 rounded-[1px] bg-[var(--wf-surface-subtle)] border border-[var(--wf-border)] text-[var(--wf-text-subtle)]">
                        {out.type}
                      </span>
                    )}
                  </dt>
                  <dd className="text-[11px] text-[var(--wf-text-muted)]">{out.description}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-[11px] text-[var(--wf-text-subtle)] italic">
              Emits processed message objects on {outputsCount} output port{outputsCount === 1 ? '' : 's'}.
            </p>
          )}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-[var(--wf-text-subtle)]">
              <span className="inline-flex items-center gap-1 font-mono">
                <Code2 className="w-3 h-3" /> Output Syntax Example
              </span>
              <button
                type="button"
                onClick={() => copyText('sample-out', sampleOutputCode)}
                className="flex items-center gap-1 hover:text-[var(--wf-terminal)] transition-colors"
              >
                {copiedKey === 'sample-out' ? (
                  <Check className="w-3 h-3 text-[var(--wf-terminal)]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copiedKey === 'sample-out' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="p-2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] font-mono text-[10px] leading-snug text-[var(--wf-text)] overflow-x-auto whitespace-pre-wrap">
              {sampleOutputCode}
            </pre>
          </div>
        </section>
      )}

      {/* Properties reference table (Node-RED style) */}
      {def?.fields && def.fields.length > 0 && (
        <section className="space-y-1.5">
          <h4 className="flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--wf-text-subtle)] border-b border-[var(--wf-border)] pb-1">
            <Sliders className="w-3 h-3" />
            <span>Properties ({def.fields.length})</span>
          </h4>
          <div className="rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] divide-y divide-[var(--wf-border)]">
            {def.fields.map((f) => {
              const defVal = formatDefault(f.default ?? def.defaultProps?.[f.key], f.type);
              return (
                <div key={f.key} className="px-2 py-1.5 space-y-0.5 text-[10.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--wf-text)] truncate">
                      {f.label}
                      {f.required ? <span className="text-red-400 ml-0.5">*</span> : null}
                    </span>
                    <span className="font-mono text-[9.5px] text-[var(--wf-text-subtle)] shrink-0">
                      {formatFieldType(f)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[9.5px] text-[var(--wf-text-subtle)]">
                    <span>
                      key: <span className="text-[var(--wf-terminal)]">{f.key}</span>
                    </span>
                    {defVal !== null && <span>default: {defVal}</span>}
                  </div>
                  {f.description && (
                    <p className="text-[10.5px] text-[var(--wf-text-muted)] pt-0.5">{f.description}</p>
                  )}
                  {!f.description && f.placeholder && (
                    <p className="text-[10px] text-[var(--wf-text-subtle)] italic">
                      eg: ({f.placeholder})
                    </p>
                  )}
                  {f.options && f.options.length > 0 && !compact && (
                    <p className="text-[10px] text-[var(--wf-text-subtle)]">
                      Options: {f.options.map((o) => o.label).join(', ')}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Custom Usage Example snippet */}
      {doc?.example && (
        <section className="space-y-1.5">
          <div className="flex items-center justify-between border-b border-[var(--wf-border)] pb-1">
            <h4 className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--wf-text-subtle)]">
              Example: {doc.example.title}
            </h4>
            <button
              type="button"
              onClick={() => copyText('custom-ex', doc.example!.code)}
              className="flex items-center gap-1 text-[10px] text-[var(--wf-text-subtle)] hover:text-[var(--wf-terminal)] transition-colors"
              title="Copy example"
            >
              {copiedKey === 'custom-ex' ? (
                <Check className="w-3 h-3 text-[var(--wf-terminal)]" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>{copiedKey === 'custom-ex' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <pre className="p-2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] font-mono text-[10.5px] leading-snug text-[var(--wf-text)] overflow-x-auto whitespace-pre-wrap">
            {doc.example.code}
          </pre>
        </section>
      )}

      {/* System & RTC Global Variables Reference */}
      {showGlobalsHint && (
        <section className="space-y-1.5">
          <button
            type="button"
            onClick={() => setShowGlobals((v) => !v)}
            className="w-full flex items-center justify-between text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--wf-text-subtle)] border-b border-[var(--wf-border)] pb-1 hover:text-[var(--wf-text)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Cpu className="w-3 h-3" />
              System &amp; RTC Globals
            </span>
            {showGlobals ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          </button>
          {showGlobals && (
            <div className="space-y-1.5">
              <p className="text-[10.5px] text-[var(--wf-text-muted)]">
                Click any variable to copy its <code>global.get(...)</code> snippet for Function/Script nodes:
              </p>
              <div className="rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] divide-y divide-[var(--wf-border)] max-h-56 overflow-y-auto wf-scroll">
                {SYSTEM_GLOBALS_REF.map((g) => {
                  const expr = `global.get("${g.path}")`;
                  return (
                    <button
                      key={g.path}
                      type="button"
                      onClick={() => copyText(g.path, expr)}
                      className="w-full px-2 py-1 text-left hover:bg-[var(--wf-surface-subtle)] flex items-center justify-between gap-2 transition-colors"
                      title={`Copy ${expr}`}
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[10px] text-[var(--wf-terminal)] truncate">
                          {g.path}
                        </div>
                        <div className="text-[9.5px] text-[var(--wf-text-subtle)] truncate">
                          {g.desc}
                        </div>
                      </div>
                      {copiedKey === g.path ? (
                        <Check className="w-3 h-3 text-[var(--wf-terminal)] shrink-0" />
                      ) : (
                        <Copy className="w-2.5 h-2.5 text-[var(--wf-text-subtle)] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Troubleshooting / Common Fixes */}
      {doc?.troubleshooting && doc.troubleshooting.length > 0 && (
        <section className="space-y-1.5">
          <h4 className="flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-amber-400 border-b border-amber-500/30 pb-1">
            <AlertTriangle className="w-3 h-3" />
            <span>Common Fixes / Troubleshooting</span>
          </h4>
          <ul className="space-y-1 pl-4 list-disc rounded-[2px] border border-amber-500/30 bg-amber-500/5 py-2 pr-2.5 text-[11px] text-[var(--wf-text-muted)]">
            {doc.troubleshooting.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Setup & Resources */}
      {doc?.resources && doc.resources.length > 0 && (
        <section className="space-y-1.5">
          <h4 className="flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--wf-text-subtle)] border-b border-[var(--wf-border)] pb-1">
            <Wrench className="w-3 h-3" />
            <span>Setup &amp; Resources</span>
          </h4>
          <div className="divide-y divide-[var(--wf-border)] rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)]">
            {doc.resources.map((res, idx) => {
              const copyable = isShellCmd(res.detail);
              const rKey = `res-${idx}`;
              return (
                <div key={`${res.label}-${idx}`} className="p-2 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-semibold text-[var(--wf-text)]">
                      {res.label}
                    </span>
                    {copyable && (
                      <button
                        type="button"
                        onClick={() => copyText(rKey, res.detail)}
                        className="flex items-center gap-1 text-[10px] font-mono text-[var(--wf-text-subtle)] hover:text-[var(--wf-terminal)] transition-colors shrink-0"
                        title="Copy command"
                      >
                        {copiedKey === rKey ? (
                          <Check className="w-3 h-3 text-[var(--wf-terminal)]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedKey === rKey ? 'Copied' : 'Copy'}</span>
                      </button>
                    )}
                  </div>
                  {copyable ? (
                    <pre className="px-1.5 py-1 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] font-mono text-[10px] text-[var(--wf-terminal)] overflow-x-auto whitespace-pre-wrap">
                      {res.detail}
                    </pre>
                  ) : (
                    <p className="text-[10.5px] text-[var(--wf-text-muted)]">{res.detail}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Tips */}
      {doc?.tips && doc.tips.length > 0 && (
        <section className="space-y-1.5">
          <h4 className="flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--wf-text-subtle)] border-b border-[var(--wf-border)] pb-1">
            <Lightbulb className="w-3 h-3" />
            <span>Tips</span>
          </h4>
          <ul className="space-y-1 pl-4 list-disc text-[11px] text-[var(--wf-text-muted)]">
            {doc.tips.map((tip, i) => (
              <li key={i}>{tip}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Node Metadata footer */}
      {!compact && node?.id && (
        <div className="pt-2 border-t border-[var(--wf-border)] space-y-0.5 font-mono text-[10px] text-[var(--wf-text-subtle)]">
          <div>
            Node ID: <span className="text-[var(--wf-text)]">{node.id}</span>
          </div>
          {node.z && (
            <div>
              Flow Tab ID: <span className="text-[var(--wf-text)]">{node.z}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface NodeHelpBrowserProps {
  palette: NodeDefinition[];
}

export function NodeHelpBrowser({ palette }: NodeHelpBrowserProps) {
  const [query, setQuery] = useState('');
  const [openType, setOpenType] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'builtin' | 'npm'>('all');
  const [showResources, setShowResources] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const npmCount = useMemo(() => palette.filter((d) => d.source === 'npm').length, [palette]);

  const copyCmd = (key: string, cmd: string) => {
    navigator.clipboard?.writeText(cmd);
    setCopiedCmd(key);
    window.setTimeout(() => setCopiedCmd((prev) => (prev === key ? null : prev)), 1400);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return palette.filter((def) => {
      if (filterMode === 'npm' && def.source !== 'npm') return false;
      if (filterMode === 'builtin' && def.source === 'npm') return false;
      if (!q) return true;
      const doc = NODE_HELP_DOCS[def.type];
      return (
        def.type.toLowerCase().includes(q) ||
        def.paletteLabel.toLowerCase().includes(q) ||
        def.category.toLowerCase().includes(q) ||
        (def.packageName || '').toLowerCase().includes(q) ||
        def.help.toLowerCase().includes(q) ||
        (doc?.summary || '').toLowerCase().includes(q) ||
        def.fields.some((f) => f.label.toLowerCase().includes(q) || f.key.toLowerCase().includes(q))
      );
    });
  }, [palette, query, filterMode]);

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <p className="text-[11.5px] text-[var(--wf-text-muted)]">
          Select a node on the canvas for full docs, sample code, and troubleshooting — or browse all nodes and quick guides below.
        </p>
        <a
          href="/api/reference-manual"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-surface)] hover:border-[var(--wf-terminal)] text-[10.5px] font-mono text-[var(--wf-terminal)] transition-colors"
        >
          <ExternalLink className="w-3 h-3" />
          Open Full Reference Manual
        </a>
      </div>

      {/* Collapsible Resources & Quick Guides */}
      <div className="rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowResources((v) => !v)}
          className="w-full px-2.5 py-1.5 flex items-center justify-between text-[10.5px] font-mono font-semibold uppercase tracking-wider text-[var(--wf-text)] hover:bg-[var(--wf-surface-subtle)] transition-colors"
        >
          <span className="inline-flex items-center gap-1.5">
            <Wrench className="w-3 h-3 text-[var(--wf-terminal)]" />
            Resources &amp; Quick Guides
          </span>
          {showResources ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </button>

        {showResources && (
          <div className="p-2.5 border-t border-[var(--wf-border)] bg-[var(--wf-panel)] space-y-3 text-[10.5px]">
            {/* Local AI Setup (GEMINI_API_KEY) */}
            <div className="space-y-1.5">
              <div className="font-mono text-[9.5px] uppercase tracking-wider text-[var(--wf-text-subtle)]">
                AI Chat &amp; AI Nodes Setup (Local)
              </div>
              <div className="p-2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] space-y-1.5">
                <p className="text-[10px] text-[var(--wf-text-muted)] leading-relaxed">
                  Create a <code className="font-mono text-[var(--wf-terminal)]">.env</code> file in the project root folder (next to <code className="font-mono">package.json</code> and <code className="font-mono">.env.example</code>), paste your key, then restart <code className="font-mono">npm run dev</code>:
                </p>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[9px] text-[var(--wf-text-subtle)]">.env</span>
                  <button
                    type="button"
                    onClick={() => copyCmd('ai-env', AI_ENV_SNIPPET)}
                    className="flex items-center gap-1 text-[9.5px] font-mono text-[var(--wf-text-subtle)] hover:text-[var(--wf-terminal)]"
                  >
                    {copiedCmd === 'ai-env' ? (
                      <Check className="w-2.5 h-2.5 text-[var(--wf-terminal)]" />
                    ) : (
                      <Copy className="w-2.5 h-2.5" />
                    )}
                    {copiedCmd === 'ai-env' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="px-1.5 py-1 rounded-[2px] bg-[var(--wf-input-bg)] font-mono text-[9.5px] text-[var(--wf-terminal)] overflow-x-auto whitespace-pre-wrap">
                  {AI_ENV_SNIPPET}
                </pre>
                <p className="text-[9.5px] text-[var(--wf-text-subtle)]">
                  Loaded automatically by <code>import &apos;dotenv/config&apos;</code> in <code>server.ts</code>. <code>.env</code> is already ignored by <code>.gitignore</code>.
                </p>
              </div>
              {/* Other Environment Variables */}
              <div className="rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] divide-y divide-[var(--wf-border)]">
                {ENV_VARS_REF.map((v) => (
                  <div key={v.name} className="px-2 py-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <code className="font-mono text-[9.5px] text-[var(--wf-terminal)]">{v.name}</code>
                      <span className="text-[9px] font-mono text-[var(--wf-text-subtle)]">{v.req}</span>
                    </div>
                    <div className="text-[9.5px] text-[var(--wf-text-muted)]">{v.note}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Endpoint Prefixes */}
            <div className="space-y-1">
              <div className="font-mono text-[9.5px] uppercase tracking-wider text-[var(--wf-text-subtle)]">
                Live Endpoint Prefixes &amp; Media Limit
              </div>
              <div className="rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] divide-y divide-[var(--wf-border)]">
                {ENDPOINTS_REF.map((ep) => (
                  <div key={ep.label} className="px-2 py-1 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--wf-text)] text-[10px]">{ep.label}</div>
                      <div className="text-[9.5px] text-[var(--wf-text-subtle)]">{ep.note}</div>
                    </div>
                    <code className="font-mono text-[9.5px] text-[var(--wf-terminal)] shrink-0">
                      {ep.path}
                    </code>
                  </div>
                ))}
              </div>
            </div>

            {/* Standard Ports & Protocols */}
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-wider text-[var(--wf-text-subtle)]">
                <Network className="w-3 h-3" />
                Standard Ports &amp; Protocols
              </div>
              <div className="rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] divide-y divide-[var(--wf-border)] max-h-48 overflow-y-auto wf-scroll">
                {STANDARD_PORTS_REF.map((p) => (
                  <div key={p.proto} className="px-2 py-1 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--wf-text)]">{p.proto}</div>
                      <div className="text-[9.5px] text-[var(--wf-text-subtle)]">{p.note}</div>
                    </div>
                    <code className="font-mono text-[9.5px] text-[var(--wf-terminal)] shrink-0">
                      {p.port}
                    </code>
                  </div>
                ))}
              </div>
            </div>

            {/* Optional Driver Install Commands */}
            <div className="space-y-1">
              <div className="font-mono text-[9.5px] uppercase tracking-wider text-[var(--wf-text-subtle)]">
                Optional Driver Install Commands
              </div>
              <div className="space-y-1.5">
                {DRIVER_INSTALLS_REF.map((d) => (
                  <div
                    key={d.label}
                    className="p-1.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--wf-text)] text-[10px]">{d.label}</span>
                      <button
                        type="button"
                        onClick={() => copyCmd(d.label, d.cmd)}
                        className="flex items-center gap-1 text-[9.5px] font-mono text-[var(--wf-text-subtle)] hover:text-[var(--wf-terminal)]"
                      >
                        {copiedCmd === d.label ? (
                          <Check className="w-2.5 h-2.5 text-[var(--wf-terminal)]" />
                        ) : (
                          <Copy className="w-2.5 h-2.5" />
                        )}
                        {copiedCmd === d.label ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <pre className="px-1.5 py-1 rounded-[2px] bg-[var(--wf-input-bg)] font-mono text-[9.5px] text-[var(--wf-terminal)] overflow-x-auto whitespace-pre-wrap">
                      {d.cmd}
                    </pre>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Error Decoder */}
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-wider text-amber-400">
                <AlertTriangle className="w-3 h-3" />
                Quick Error Decoder
              </div>
              <div className="rounded-[2px] border border-amber-500/30 bg-amber-500/5 divide-y divide-amber-500/20">
                {ERROR_DECODER_REF.map((e) => (
                  <div key={e.code} className="px-2 py-1.5 space-y-0.5">
                    <div className="font-mono text-[9.5px] font-semibold text-amber-300">{e.code}</div>
                    <div className="text-[10px] text-[var(--wf-text-muted)]">{e.fix}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="relative">
        <Search className="w-3.5 h-3.5 text-[var(--wf-text-subtle)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="eg: (mqtt, modbus, opcua, excel...)"
          className="w-full h-7 pl-7 pr-2 text-[11px] rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/75 focus:outline-none focus:border-[var(--wf-terminal)]"
        />
      </div>

      <div className="flex items-center gap-1 text-[10px] font-mono">
        {(['all', 'builtin', 'npm'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setFilterMode(m)}
            className={`px-2 py-0.5 rounded-[2px] border uppercase transition-colors ${
              filterMode === m
                ? 'border-[var(--wf-terminal)] bg-[var(--wf-terminal)]/15 text-[var(--wf-terminal)] font-semibold'
                : 'border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)]'
            }`}
          >
            {m === 'npm' ? `npm (${npmCount})` : m}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--wf-text-subtle)]">
        <BookOpen className="w-3 h-3" />
        <span>Node Reference ({filtered.length})</span>
      </div>

      <div className="divide-y divide-[var(--wf-border)] border border-[var(--wf-border)] rounded-[2px] bg-[var(--wf-surface-subtle)]">
        {filtered.length === 0 ? (
          <p className="p-2.5 text-[11px] text-[var(--wf-text-subtle)]">
            {filterMode === 'npm'
              ? 'No npm package nodes installed yet. Open Packages to install Node-RED npm packages.'
              : 'No matching nodes.'}
          </p>
        ) : (
          filtered.map((def) => {
            const isOpen = openType === def.type;
            const style = getNodeStyle(def.type, def);
            return (
              <div key={def.type}>
                <button
                  type="button"
                  onClick={() => setOpenType(isOpen ? null : def.type)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 text-left hover:bg-[var(--wf-surface)] transition-colors"
                >
                  {isOpen ? (
                    <ChevronDown className="w-3 h-3 text-[var(--wf-text-subtle)] shrink-0" />
                  ) : (
                    <ChevronRight className="w-3 h-3 text-[var(--wf-text-subtle)] shrink-0" />
                  )}
                  <span
                    className="w-2.5 h-2.5 rounded-[1px] shrink-0 border border-black/15"
                    style={{ background: style.headerBg }}
                  />
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--wf-text)] truncate">
                    {def.paletteLabel}
                  </span>
                  {def.source === 'npm' && (
                    <span className="px-1 rounded-[1px] bg-[var(--wf-terminal)]/15 text-[var(--wf-terminal)] text-[8.5px] font-mono uppercase shrink-0">
                      npm
                    </span>
                  )}
                  <span className="ml-auto text-[9px] font-mono uppercase text-[var(--wf-text-subtle)] shrink-0">
                    {def.category}
                  </span>
                </button>
                {isOpen && (
                  <div className="px-2.5 py-2.5 border-t border-[var(--wf-border)] bg-[var(--wf-panel)]">
                    <NodeHelpPanel def={def} compact />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
