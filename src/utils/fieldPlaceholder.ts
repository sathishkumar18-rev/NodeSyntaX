import type { NodeDefinition, NodeFieldDef } from '../types/flow';

function formatEg(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^eg:/i.test(trimmed)) return trimmed;
  return `eg: (${trimmed})`;
}

/**
 * Generates a user-friendly light-shaded "eg: (...)" placeholder for every
 * empty node property box so users always know what syntax or data to enter.
 */
export function getSmartPlaceholder(
  field: NodeFieldDef,
  def?: NodeDefinition,
  typedType?: string,
): string {
  if (field.type === 'typedInput') {
    switch (typedType) {
      case 'date':
        return 'eg: (auto Unix timestamp ms)';
      case 'num':
        return 'eg: (42.5)';
      case 'bool':
        return 'eg: (true or false)';
      case 'json':
        return 'eg: ({"temp": 24.5, "ok": true})';
      case 'msg':
        return 'eg: (payload or topic)';
      case 'flow':
        return 'eg: (counter or sensor.value)';
      case 'global':
        return 'eg: (rtc.time or system.hostname)';
      case 'env':
        return 'eg: (MY_ENV_VAR)';
      case 're':
        return 'eg: (^ERROR_\\d+$)';
      case 'bin':
        return 'eg: (raw bytes or hex string)';
      default:
        return field.placeholder ? formatEg(field.placeholder) : 'eg: (Hello world)';
    }
  }

  if (field.placeholder && field.placeholder.trim()) {
    return formatEg(field.placeholder);
  }

  const key = field.key.toLowerCase();
  const label = field.label.toLowerCase();

  if (field.type === 'password') {
    if (key.includes('token') || key.includes('bearer')) return 'eg: (sk_live_... or Bearer token)';
    if (key.includes('key') || key.includes('secret')) return 'eg: (your-secret-key)';
    return 'eg: (••••••••)';
  }

  if (field.type === 'color') return 'eg: (#0d9488)';

  if (field.type === 'number') {
    if (key.includes('port')) return 'eg: (1883 or 5432)';
    if (key.includes('timeout')) return 'eg: (5000)';
    if (key.includes('interval') || key.includes('repeat') || key.includes('delay')) return 'eg: (10)';
    if (key.includes('min')) return 'eg: (0)';
    if (key.includes('max')) return 'eg: (100)';
    if (key.includes('height')) return 'eg: (260)';
    if (key.includes('count') || key.includes('limit')) return 'eg: (10)';
    if (key.includes('output')) return 'eg: (1)';
    if (key.includes('addr')) return 'eg: (0)';
    if (field.default !== undefined && field.default !== '') return `eg: (${String(field.default)})`;
    return 'eg: (123)';
  }

  if (field.type === 'json') {
    if (key.includes('header')) return 'eg: ({"Authorization": "Bearer ..."})';
    if (key.includes('schema')) return 'eg: ({"type": "object", "properties": {}})';
    if (key.includes('param')) return 'eg: ({"id": 1})';
    return 'eg: ({"key": "value"})';
  }

  if (field.type === 'code') {
    if (field.language === 'sql') return 'eg: (SELECT * FROM sensors LIMIT 10;)';
    if (field.language === 'html') return 'eg: (<div>{{payload}}</div>)';
    return 'eg: (return msg;)';
  }

  if (field.type === 'textarea') {
    if (key.includes('query') || key.includes('sql')) return 'eg: (SELECT * FROM table_name LIMIT 25;)';
    if (key.includes('prompt') || key.includes('system')) return 'eg: (Summarize {{payload}} in 2 lines)';
    if (key.includes('info') || key.includes('note')) return 'eg: (Notes about how this flow works...)';
    return 'eg: (Enter multi-line text...)';
  }

  // Contextual text field hints
  if (key === 'name' || key === 'label') {
    const nodeLabel = def?.paletteLabel ? def.paletteLabel.toUpperCase() : 'NODE';
    return `eg: (My ${nodeLabel} Node)`;
  }
  if (key.includes('topic')) return 'eg: (sensors/room1/temp)';
  if (key.includes('url') || key.includes('endpoint')) {
    if (def?.type === 'http in') return 'eg: (/api/status)';
    if (def?.type === 'webhook in') return 'eg: (github-events)';
    if (def?.type?.includes('websocket')) return 'eg: (wss://echo.websocket.org)';
    if (def?.type?.includes('opcua')) return 'eg: (opc.tcp://192.168.1.10:4840)';
    return 'eg: (https://api.example.com/data)';
  }
  if (key.includes('broker')) return 'eg: (mqtt://broker.hivemq.com:1883)';
  if (key.includes('host') || key.includes('server')) return 'eg: (127.0.0.1 or db.example.com)';
  if (key.includes('port') || key.includes('serial')) return 'eg: (502 or /dev/ttyUSB0)';
  if (key.includes('path') || key.includes('file')) return 'eg: (reports/output.xlsx)';
  if (key.includes('sheet')) return 'eg: (Sheet1)';
  if (key.includes('range')) return 'eg: (A1:D20)';
  if (key.includes('database') || key === 'db') return 'eg: (app_data.db or telemetry)';
  if (key.includes('user')) return 'eg: (admin)';
  if (key.includes('email') || key === 'to' || key === 'from' || key === 'cc' || key === 'bcc') {
    return 'eg: (alerts@example.com)';
  }
  if (key.includes('subject')) return 'eg: (Alert: High Temperature)';
  if (key.includes('group')) return 'eg: (Overview)';
  if (key.includes('unit')) return 'eg: (°C, %, kW, ms)';
  if (key.includes('source')) return 'eg: (https://... or /api/media/file.png)';
  if (key.includes('caption')) return 'eg: (Live Camera Feed)';
  if (key.includes('prop') || key === 'field' || key === 'target' || key === 'complete') {
    return 'eg: (payload)';
  }
  if (key.includes('sep') || key.includes('joiner') || key === 'splt') return 'eg: (, or \\n)';
  if (key.includes('tag')) return 'eg: (Program:Main.Temp)';
  if (key.includes('event')) return 'eg: (sensor_alert)';
  if (key.includes('tool')) return 'eg: (get_temperature)';
  if (key.includes('model')) return 'eg: (gemini-helium)';
  if (key.includes('label') || label.includes('label')) return 'eg: (positive, neutral, negative)';
  if (key.includes('cwd')) return 'eg: (NodeSyntaX/data)';
  if (key.includes('repeat')) return 'eg: (5 = every 5 seconds)';
  if (key.includes('status')) return 'eg: (200)';
  if (key.includes('contenttype')) return 'eg: (application/json)';
  if (key.includes('gap')) return 'eg: (0.5 or 5%)';
  if (key.includes('reset')) return 'eg: (reset)';

  if (field.default !== undefined && field.default !== null && String(field.default).trim() !== '') {
    return `eg: (${String(field.default).slice(0, 28)})`;
  }
  return `eg: (${field.label || field.key})`;
}
