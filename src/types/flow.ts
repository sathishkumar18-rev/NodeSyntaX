export type TypedValueType =
  | 'str'
  | 'num'
  | 'bool'
  | 'json'
  | 'bin'
  | 'date'
  | 'env'
  | 'msg'
  | 'flow'
  | 'global'
  | 're';

export interface CableTie {
  id: string;
  x: number;
  y: number;
  wires: string[]; // wire keys: `${from}:${port}:${to}`
}

export interface FlowNode {
  id: string;
  type: string;
  z?: string; // tab or subflow id
  g?: string; // group id
  name?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  d?: boolean; // disabled
  wires?: string[][];
  info?: string;
  // Tab / Subflow / Group fields
  label?: string;
  disabled?: boolean;
  locked?: boolean;
  nodes?: string[];
  cableTies?: CableTie[];
  style?: Record<string, string>;
  in?: Array<{ x: number; y: number; wires?: Array<{ id: string; port?: number }> }>;
  out?: Array<{ x: number; y: number; wires?: Array<{ id: string; port?: number }> }>;
  status?: { x: number; y: number; wires?: Array<{ id: string; port?: number }> };
  env?: Array<{ name: string; value: string; type: string }>;
  inputLabels?: string[];
  outputLabels?: string[];
  // Dynamic node properties matching Node-RED JSON format
  [key: string]: unknown;
}

export interface NodeStatus {
  fill?: 'red' | 'green' | 'yellow' | 'blue' | 'grey' | 'purple';
  shape?: 'ring' | 'dot';
  text?: string;
}

export interface NodeFieldDef {
  key: string;
  label: string;
  type:
    | 'text'
    | 'number'
    | 'boolean'
    | 'select'
    | 'textarea'
    | 'code'
    | 'json'
    | 'typedInput'
    | 'rules'
    | 'changeRules'
    | 'injectProps'
    | 'envList'
    | 'password'
    | 'color'
    | 'multiselect';
  default?: unknown;
  options?: Array<{ value: string; label: string }>;
  placeholder?: string;
  description?: string;
  rows?: number;
  typeField?: string;
  types?: TypedValueType[];
  language?: string;
  required?: boolean;
  configType?: string;
  configFields?: NodeFieldDef[];
}

export interface NodeDefinition {
  type: string;
  category: string;
  color: string;
  textColor?: string;
  icon: string;
  inputs: number;
  outputs: number;
  inputLabels?: string[];
  outputLabels?: string[];
  align?: 'left' | 'right';
  button?: {
    enabled?: boolean;
    action: 'inject' | 'debug-toggle' | 'ui-click';
  };
  paletteLabel: string;
  labelField?: string;
  defaultProps: Record<string, unknown>;
  fields: NodeFieldDef[];
  help: string;
  source: 'builtin' | 'npm';
  packageName?: string;
  outputCountField?: string;
}

export interface DebugMessage {
  id: string;
  nodeId: string;
  nodeName: string;
  nodeType: string;
  tabId: string;
  tabName: string;
  topic?: string;
  property: string;
  payload: unknown;
  payloadType: string;
  timestamp: string;
  level: 'log' | 'warn' | 'error';
  rawMsg?: Record<string, unknown>;
}

export type DashboardWidgetType =
  | 'ui_gauge'
  | 'ui_text'
  | 'ui_chart'
  | 'ui_button'
  | 'ui_switch'
  | 'ui_template'
  | 'ui_media'
  | 'ui_table'
  | 'ui_form'
  | 'ui_dropdown'
  | 'ui_numeric'
  | 'ui_slider'
  | 'ui_text_input'
  | 'ui_date_picker'
  | 'ui_colour_picker'
  | 'ui_button_group'
  | 'ui_toast'
  | 'ui_kpi'
  | 'ui_donut'
  | 'ui_ring'
  | 'ui_ranked_bars'
  | 'ui_alerts'
  | 'ui_timeline'
  | 'ui_map';

export interface DashboardOptionItem {
  label: string;
  value: string;
}

export interface DashboardFormFieldItem {
  name: string;
  label: string;
  type: 'text' | 'number' | 'password' | 'email' | 'checkbox' | 'select' | 'textarea' | 'date' | 'time';
  required?: boolean;
  placeholder?: string;
  options?: string[];
  defaultValue?: string;
}

export interface DashboardWidgetState {
  nodeId: string;
  type: DashboardWidgetType;
  label: string;
  group: string;
  tabId: string;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  value: unknown;
  history?: Array<{ t: number; v: number }>;
  updatedAt?: string;
  color?: string;
  html?: string;
  templateLanguage?: 'html' | 'csharp';
  height?: number;
  error?: string;
  mediaUrl?: string;
  mediaType?: 'auto' | 'image' | 'gif' | 'video' | 'audio' | 'svg' | 'pdf';
  fit?: 'contain' | 'cover' | 'fill';
  controls?: boolean;
  autoplay?: boolean;
  loop?: boolean;
  muted?: boolean;
  caption?: string;
  options?: DashboardOptionItem[];
  formFields?: DashboardFormFieldItem[];
  submitLabel?: string;
  cancelLabel?: string;
  placeholder?: string;
  inputType?: string;
  pageSize?: number;
  searchable?: boolean;
  showExport?: boolean;
  severity?: 'info' | 'success' | 'warning' | 'error';
  columns?: string[];
  trend?: string;
  trendDir?: 'up' | 'down' | 'flat';
  subtitle?: string;
  buttonLabel?: string;
  statusLabel?: string;
}

export interface InstalledPackage {
  name: string;
  version: string;
  description?: string;
  nodes: string[];
  loaded: boolean;
  error?: string;
  installedAt?: string;
}

export interface RuntimeSnapshot {
  running: boolean;
  deployedAt: string | null;
  flowCount: number;
  nodeCount: number;
  activeTimers: number;
  httpEndpoints: Array<{ method: string; path: string; nodeId: string; tabName: string }>;
  mqttTopics: string[];
  npmPackageCount: number;
  nodeStatuses: Record<string, NodeStatus>;
  dashboardWidgets: DashboardWidgetState[];
  files: Array<{ name: string; size: number; modified: string }>;
}

export interface DashboardLayoutWidgetConfig {
  nodeId: string;
  title?: string;
  groupId?: string;
  colSpan?: 1 | 2 | 3 | 4;
  rowHeight?: 'compact' | 'normal' | 'tall';
  hidden?: boolean;
  deleted?: boolean;
  accentColor?: string;
  order: number;
  min?: number;
  max?: number;
  unit?: string;
  warnAt?: number;
  critAt?: number;
  showStats?: boolean;
  buttonLabel?: string;
  onLabel?: string;
  offLabel?: string;
}

export interface DashboardLayoutGroupConfig {
  id: string;
  title: string;
  order: number;
  columns?: 1 | 2 | 3 | 4;
  collapsed?: boolean;
}

export type DashboardElementType =
  | 'gauge'
  | 'metric'
  | 'chart'
  | 'progress'
  | 'led'
  | 'text'
  | 'table'
  | 'notification'
  | 'button'
  | 'buttongroup'
  | 'switch'
  | 'slider'
  | 'numeric'
  | 'dropdown'
  | 'input'
  | 'form'
  | 'date'
  | 'color'
  | 'heading'
  | 'note'
  | 'divider'
  | 'image'
  | 'media'
  | 'template'
  | 'kpi'
  | 'donut'
  | 'map'
  | 'alerts'
  | 'ranked_bars'
  | 'posture_ring'
  | 'timeline';

export interface DashboardVariableBinding {
  source: 'none' | 'global' | 'flow' | 'widget';
  key?: string;
  flowId?: string;
}

export interface DashboardElementAction {
  writeTarget?: 'none' | 'global' | 'flow';
  writeKey?: string;
  writeFlowId?: string;
  triggerNodeId?: string;
  payload?: string;
}

export interface DashboardElementProps {
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  decimals?: number;
  staticValue?: string;
  content?: string;
  imageUrl?: string;
  mediaUrl?: string;
  mediaType?: 'auto' | 'image' | 'gif' | 'video' | 'audio' | 'svg' | 'pdf';
  fit?: 'contain' | 'cover' | 'fill';
  controls?: boolean;
  autoplay?: boolean;
  loop?: boolean;
  muted?: boolean;
  caption?: string;
  onLabel?: string;
  offLabel?: string;
  buttonLabel?: string;
  placeholder?: string;
  inputType?: 'text' | 'number' | 'password' | 'email' | 'date' | 'time';
  templateCode?: string;
  height?: number;
  optionsText?: string;
  formFieldsText?: string;
  submitLabel?: string;
  cancelLabel?: string;
  pageSize?: number;
  searchable?: boolean;
  showExport?: boolean;
  columnsText?: string;
  severity?: 'info' | 'success' | 'warning' | 'error';
  sampleDataText?: string;
  trend?: string;
  trendDir?: 'up' | 'down' | 'flat';
  subtitle?: string;
  statusLabel?: string;
}

export interface DashboardElementConfig {
  id: string;
  type: DashboardElementType;
  title: string;
  groupId: string;
  order: number;
  colSpan?: 1 | 2 | 3 | 4;
  rowHeight?: 'compact' | 'normal' | 'tall';
  accentColor?: string;
  hidden?: boolean;
  binding?: DashboardVariableBinding;
  action?: DashboardElementAction;
  props?: DashboardElementProps;
}

export interface DashboardLayoutConfig {
  title: string;
  subtitle?: string;
  maxWidth: 'standard' | 'wide' | 'full';
  defaultColumns: 1 | 2 | 3 | 4;
  gap: 'tight' | 'normal' | 'loose';
  showTimestamps: boolean;
  showSidebar?: boolean;
  groups: DashboardLayoutGroupConfig[];
  widgets: Record<string, DashboardLayoutWidgetConfig>;
  elements?: DashboardElementConfig[];
}

export interface RegistryPackageResult {
  name: string;
  version: string;
  description: string;
  author?: string;
  updated?: string;
  keywords?: string[];
  installed?: boolean;
  weeklyDownloads?: number;
}

export interface ContextSnapshot {
  global: Record<string, unknown>;
  flow: Record<string, Record<string, unknown>>;
  node: Record<string, Record<string, unknown>>;
}

export interface WsServerEvent {
  type:
    | 'snapshot'
    | 'debug'
    | 'status'
    | 'wire:pulse'
    | 'node:pulse'
    | 'dashboard:update'
    | 'npm:log'
    | 'npm:updated'
    | 'palette:updated'
    | 'flows:deployed'
    | 'runtime:state'
    | 'context:update'
    | 'error';
  data: unknown;
}
