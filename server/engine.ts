import { type ChildProcess, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import type express from 'express';
import * as yaml from 'js-yaml';
import mqtt, { type MqttClient } from 'mqtt';
import WebSocket from 'ws';
import type {
  ContextSnapshot,
  DashboardWidgetState,
  DebugMessage,
  FlowNode,
  NodeDefinition,
  NodeStatus,
  RuntimeSnapshot,
  WsServerEvent,
} from '../src/types/flow.ts';
import {
  parseDashboardColumns,
  parseDashboardFormFields,
  parseDashboardOptions,
} from '../src/utils/dashboardParsers.ts';
import {
  INDUSTRIAL_NODE_TYPES,
  INDUSTRIAL_TRIGGER_TYPES,
  IndustrialRuntime,
} from './industrial/runtime.ts';
import { INTEGRATION_NODE_TYPES } from './integrations/palette.ts';
import { IntegrationsRuntime } from './integrations/runtime.ts';
import { NpmNodeManager, type RedNodeInstance } from './npm-manager.ts';
import { BUILTIN_NODES } from './palette.ts';
import {
  DATA_DIR,
  listDataFiles,
  loadContextFromDisk,
  loadFlowsFromDisk,
  resolveNodeFilePath,
  saveContextToDisk,
  saveFlowsToDisk,
} from './persistence.ts';
import { buildSystemGlobals } from './system-globals.ts';
import {
  cloneMessage,
  compareObjects,
  deleteObjectProperty,
  ensureString,
  generateId,
  getObjectProperty,
  mqttTopicMatch,
  objectToSimpleXml,
  parseCsvString,
  renderMustache,
  setObjectProperty,
  simpleXmlToObject,
  toCsvString,
  validateExternalUrl,
  validateMqttUrl,
  validateWsUrl,
} from './red-utils.ts';

interface PendingHttpResponse {
  res: express.Response;
  timer: NodeJS.Timeout;
}

interface HttpEndpointEntry {
  method: string;
  path: string;
  nodeId: string;
  tabName: string;
}

export class FlowEngine {
  private flows: FlowNode[] = [];
  private activeNodes: Map<string, FlowNode> = new Map();
  private customInstances: Map<string, RedNodeInstance> = new Map();
  private tabs: Map<string, FlowNode> = new Map();
  private subflows: Map<string, FlowNode> = new Map();

  private timers: Set<NodeJS.Timeout> = new Set();
  private nodeStatuses: Map<string, NodeStatus> = new Map();
  private debugHistory: DebugMessage[] = [];
  private dashboardWidgets: Map<string, DashboardWidgetState> = new Map();
  private pendingHttp: Map<string, PendingHttpResponse> = new Map();
  private httpEndpoints: HttpEndpointEntry[] = [];
  private pendingLinkCalls: Map<string, { callerId: string; timer: NodeJS.Timeout }> = new Map();

  // Context stores
  private globalContext: Record<string, unknown> = {};
  private flowContext: Record<string, Record<string, unknown>> = {};
  private nodeContext: Record<string, Record<string, unknown>> = {};
  private contextSaveTimer: NodeJS.Timeout | null = null;

  // Stateful node memory
  private rbeState: Map<string, Map<string, unknown>> = new Map();
  private joinBuffers: Map<string, Map<string, { msgs: Record<string, unknown>[]; timer?: NodeJS.Timeout }>> =
    new Map();
  private batchBuffers: Map<string, Record<string, unknown>[]> = new Map();
  private triggerState: Map<string, { timer: NodeJS.Timeout; lastMsg: Record<string, unknown> }> = new Map();
  private delayQueues: Map<string, { queue: Record<string, unknown>[]; timer: NodeJS.Timeout | null }> = new Map();
  private funcFinalizers: Array<() => void> = [];
  private activeProcesses: Set<ChildProcess> = new Set();

  // External MQTT client pool (no built-in broker)
  private mqttClients: Map<string, MqttClient> = new Map();
  private mqttClientNodes: Map<string, Set<string>> = new Map();
  private mqttInSubs: Array<{ clientKey: string; nodeId: string; pattern: string; datatype: string }> = [];
  private mqttActiveTopics: Set<string> = new Set();

  // WebSocket client pool and user-defined server paths
  private wsClients: Map<string, WebSocket> = new Map();
  private wsClientNodes: Map<string, Set<string>> = new Map();
  private wsServerPaths: Set<string> = new Set();

  // State
  private running = true;
  private deployedAt: string | null = null;
  private broadcast: (event: WsServerEvent) => void;
  private wsFlowBroadcast: (path: string, payload: unknown) => void;
  public npmManager: NpmNodeManager;
  private industrial: IndustrialRuntime;
  private integrations: IntegrationsRuntime;

  constructor(
    httpNodeRouter: express.Router,
    httpAdminRouter: express.Router,
    broadcast: (event: WsServerEvent) => void,
    wsFlowBroadcast: (path: string, payload: unknown) => void,
  ) {
    this.broadcast = broadcast;
    this.wsFlowBroadcast = wsFlowBroadcast;

    const persistedCtx = loadContextFromDisk();
    this.globalContext = persistedCtx.global;
    this.flowContext = persistedCtx.flow;

    this.npmManager = new NpmNodeManager({
      onLog: (line, pkgName) => {
        this.broadcast({ type: 'npm:log', data: { line, pkgName, ts: new Date().toISOString() } });
      },
      onPaletteUpdated: () => {
        this.broadcast({ type: 'palette:updated', data: this.getPalette() });
      },
      onPackagesUpdated: () => {
        this.broadcast({ type: 'npm:updated', data: this.npmManager.getInstalledPackages() });
      },
      getNodeInstance: (id) => this.customInstances.get(id),
      eachNodeConfig: (cb) => {
        for (const n of this.flows) cb(n);
      },
      createNodeBase: (nodeObj, config) => this.initRedNodeInstance(nodeObj, config),
      evaluateProp: (value, type, node, msg) =>
        this.evaluateTypedValue(value, type, node as FlowNode, msg as Record<string, unknown>),
      httpNodeRouter,
      httpAdminRouter,
    });

    this.industrial = new IndustrialRuntime({
      setStatus: (nodeId, status) => this.setNodeStatus(nodeId, status),
      emitError: (node, err, msg) => this.emitError(node, err, msg),
      send: (node, out) => this.sendFromNode(node, out),
      isRunning: () => this.running,
    });

    this.integrations = new IntegrationsRuntime({
      setNodeStatus: (nodeId, status) => this.setNodeStatus(nodeId, status),
      emitError: (node, err, msg) => this.emitError(node, err, msg),
      sendFromNode: (node, out) => this.sendFromNode(node, out),
      isRunning: () => this.running,
      resolveFilePath: (node, msg) => this.resolveDynamicFilePath(node, msg),
    });

    this.flows = loadFlowsFromDisk();
  }

  public init(): void {
    this.npmManager.loadAllInstalled();
    this.deploy(this.flows, true, false);
  }

  public getFlows(): FlowNode[] {
    return this.flows;
  }

  public getDebugHistory(): DebugMessage[] {
    return this.debugHistory;
  }

  public clearDebugHistory(): void {
    this.debugHistory = [];
  }

  public getPalette(): NodeDefinition[] {
    const subflowDefs: NodeDefinition[] = [];
    for (const sf of this.subflows.values()) {
      subflowDefs.push({
        type: `subflow:${sf.id}`,
        category: String(sf.category || 'subflows'),
        color: String(sf.color || '#DDAA99'),
        textColor: '#111827',
        icon: 'boxes',
        inputs: sf.in?.length || 0,
        outputs: sf.out?.length || 0,
        paletteLabel: sf.name || 'subflow',
        labelField: 'name',
        defaultProps: { name: sf.name || 'subflow' },
        fields: [
          { key: 'name', label: 'Name', type: 'text' },
          ...(sf.env || []).map((e) => ({
            key: `env_${e.name}`,
            label: `Env: ${e.name}`,
            type: 'text' as const,
            default: e.value,
          })),
        ],
        help: sf.info || 'Reusable subflow template.',
        source: 'builtin',
      });
    }
    return [...BUILTIN_NODES, ...this.npmManager.getDefinitions(), ...subflowDefs];
  }

  private getSystemGlobals() {
    return buildSystemGlobals({
      running: this.running,
      deployedAt: this.deployedAt,
      flowCount: this.tabs.size,
      nodeCount: Array.from(this.activeNodes.values()).length,
      activeTimers: this.timers.size,
      npmPackageCount: this.npmManager.getInstalledPackages().length,
      httpEndpointCount: this.httpEndpoints.length,
      mqttTopicCount: this.mqttActiveTopics.size,
      fileCount: listDataFiles().length,
    });
  }

  private getMergedGlobalContext(): Record<string, unknown> {
    const sys = this.getSystemGlobals();
    return {
      ...this.globalContext,
      rtc: sys.rtc,
      system: sys.system,
      app: sys.app,
    };
  }

  public getContextSnapshot(): ContextSnapshot {
    return {
      global: this.getMergedGlobalContext(),
      flow: Object.fromEntries(Object.entries(this.flowContext).map(([k, v]) => [k, { ...v }])),
      node: Object.fromEntries(Object.entries(this.nodeContext).map(([k, v]) => [k, { ...v }])),
    };
  }

  public clearContext(scope: 'global' | 'flow' | 'node', id?: string): void {
    if (scope === 'global') this.globalContext = {};
    else if (scope === 'flow' && id) delete this.flowContext[id];
    else if (scope === 'node' && id) delete this.nodeContext[id];
    this.scheduleContextSave();
    this.broadcast({ type: 'context:update', data: this.getContextSnapshot() });
  }

  public setContextValue(
    scope: 'global' | 'flow',
    key: string,
    value: unknown,
    flowId?: string,
  ): boolean {
    const cleanedKey = String(key || '').trim();
    if (!cleanedKey) return false;
    const parts = cleanedKey.split('.').filter(Boolean);
    if (
      parts.length === 0 ||
      parts.some((p) => p === '__proto__' || p === 'constructor' || p === 'prototype')
    ) {
      return false;
    }

    let root: Record<string, unknown>;
    if (scope === 'global') {
      root = this.globalContext;
    } else {
      const targetFlowId = String(flowId || '').trim() || Array.from(this.tabs.keys())[0];
      if (!targetFlowId) return false;
      if (!this.flowContext[targetFlowId]) this.flowContext[targetFlowId] = {};
      root = this.flowContext[targetFlowId];
    }

    if (parts.length === 1) {
      root[parts[0]] = value;
    } else {
      let curr: Record<string, unknown> = root;
      for (let i = 0; i < parts.length - 1; i++) {
        const seg = parts[i];
        const next = curr[seg];
        if (!next || typeof next !== 'object' || Array.isArray(next)) {
          curr[seg] = {};
        }
        curr = curr[seg] as Record<string, unknown>;
      }
      curr[parts[parts.length - 1]] = value;
    }

    this.scheduleContextSave();
    this.broadcast({ type: 'context:update', data: this.getContextSnapshot() });
    return true;
  }

  public getSnapshot(): RuntimeSnapshot {
    return {
      running: this.running,
      deployedAt: this.deployedAt,
      flowCount: this.tabs.size,
      nodeCount: Array.from(this.activeNodes.values()).length,
      activeTimers: this.timers.size,
      httpEndpoints: this.httpEndpoints,
      mqttTopics: Array.from(this.mqttActiveTopics),
      npmPackageCount: this.npmManager.getInstalledPackages().length,
      nodeStatuses: Object.fromEntries(this.nodeStatuses.entries()),
      dashboardWidgets: Array.from(this.dashboardWidgets.values()),
      files: listDataFiles(),
    };
  }

  private scheduleContextSave(): void {
    if (this.contextSaveTimer) clearTimeout(this.contextSaveTimer);
    this.contextSaveTimer = setTimeout(() => {
      saveContextToDisk({ global: this.globalContext, flow: this.flowContext });
      this.contextSaveTimer = null;
    }, 300);
  }

  private clearRuntime(): void {
    for (const t of this.timers) clearInterval(t);
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();

    for (const state of this.triggerState.values()) clearTimeout(state.timer);
    this.triggerState.clear();

    for (const dq of this.delayQueues.values()) {
      if (dq.timer) clearTimeout(dq.timer);
    }
    this.delayQueues.clear();

    for (const map of this.joinBuffers.values()) {
      for (const entry of map.values()) {
        if (entry.timer) clearTimeout(entry.timer);
      }
    }
    this.joinBuffers.clear();
    this.batchBuffers.clear();
    this.rbeState.clear();

    for (const p of this.pendingHttp.values()) {
      clearTimeout(p.timer);
      if (!p.res.headersSent) p.res.status(503).json({ error: 'Flow redeployed' });
    }
    this.pendingHttp.clear();

    for (const lc of this.pendingLinkCalls.values()) clearTimeout(lc.timer);
    this.pendingLinkCalls.clear();

    for (const fn of this.funcFinalizers) {
      try {
        fn();
      } catch {
        // ignore finalizer error on shutdown
      }
    }
    this.funcFinalizers = [];

    for (const proc of this.activeProcesses) {
      try {
        proc.kill();
      } catch {
        // ignore kill error on shutdown
      }
    }
    this.activeProcesses.clear();

    for (const inst of this.customInstances.values()) {
      try {
        inst.emit('close', () => {});
      } catch {
        // ignore close error
      }
    }
    this.customInstances.clear();

    for (const client of this.mqttClients.values()) {
      try {
        client.end(true);
      } catch {
        // ignore mqtt shutdown error
      }
    }
    this.mqttClients.clear();
    this.mqttClientNodes.clear();
    this.mqttInSubs = [];
    this.mqttActiveTopics.clear();

    for (const ws of this.wsClients.values()) {
      try {
        ws.removeAllListeners();
        ws.close();
      } catch {
        // ignore ws shutdown error
      }
    }
    this.wsClients.clear();
    this.wsClientNodes.clear();
    this.wsServerPaths.clear();
    this.industrial.disposeAll();
    this.integrations.disposeAll();

    this.httpEndpoints = [];
    this.nodeStatuses.clear();
  }

  public stop(): void {
    this.running = false;
    this.clearRuntime();
    this.broadcast({ type: 'runtime:state', data: this.getSnapshot() });
  }

  public start(): void {
    this.running = true;
    this.deploy(this.flows, false, true);
  }

  public deploy(nextFlows: FlowNode[], persist = true, startRuntime = true): RuntimeSnapshot {
    if (!Array.isArray(nextFlows)) {
      throw new Error('Flows payload must be an array of nodes');
    }
    this.clearRuntime();
    this.flows = nextFlows;
    if (persist) saveFlowsToDisk(this.flows);

    this.tabs.clear();
    this.subflows.clear();
    this.activeNodes.clear();
    this.dashboardWidgets.clear();

    for (const n of this.flows) {
      if (n.type === 'tab') this.tabs.set(n.id, n);
      else if (n.type === 'subflow') this.subflows.set(n.id, n);
    }

    for (const n of this.flows) {
      if (n.type === 'tab' || n.type === 'subflow' || n.type === 'group') continue;
      const tab = n.z ? this.tabs.get(n.z) : undefined;
      if (tab?.disabled || n.d) continue;
      this.activeNodes.set(n.id, n);
    }

    this.deployedAt = new Date().toISOString();
    this.running = startRuntime;

    // Pre-initialize npm config nodes before flow nodes so RED.nodes.getNode(id) always resolves
    if (startRuntime) {
      for (const node of this.activeNodes.values()) {
        if (!this.npmManager.isConfigNodeType(node.type)) continue;
        const cfgCtor = this.npmManager.getConstructor(node.type);
        if (cfgCtor) {
          try {
            const instance = new EventEmitter() as RedNodeInstance;
            cfgCtor.call(instance, node);
            this.customInstances.set(node.id, instance);
          } catch (err) {
            this.emitError(node, err as Error);
          }
        }
      }
    }

    // Initialize active nodes
    for (const node of this.activeNodes.values()) {
      if (this.npmManager.isConfigNodeType(node.type)) continue;
      // Dashboard widgets
      if (
        node.type === 'ui_gauge' ||
        node.type === 'ui_text' ||
        node.type === 'ui_chart' ||
        node.type === 'ui_button' ||
        node.type === 'ui_switch' ||
        node.type === 'ui_template' ||
        node.type === 'ui_media' ||
        node.type === 'ui_table' ||
        node.type === 'ui_form' ||
        node.type === 'ui_dropdown' ||
        node.type === 'ui_numeric' ||
        node.type === 'ui_slider' ||
        node.type === 'ui_text_input' ||
        node.type === 'ui_date_picker' ||
        node.type === 'ui_colour_picker' ||
        node.type === 'ui_button_group' ||
        node.type === 'ui_toast' ||
        node.type === 'ui_kpi' ||
        node.type === 'ui_donut' ||
        node.type === 'ui_ring' ||
        node.type === 'ui_ranked_bars' ||
        node.type === 'ui_alerts' ||
        node.type === 'ui_timeline' ||
        node.type === 'ui_map'
      ) {
        const isTemplate = node.type === 'ui_template';
        const isMedia = node.type === 'ui_media';
        const isTable = node.type === 'ui_table';
        const isForm = node.type === 'ui_form';
        const isOptions = node.type === 'ui_dropdown' || node.type === 'ui_button_group';
        const isToast = node.type === 'ui_toast';
        const tplLang = String(node.language || 'html').toLowerCase() === 'csharp' ? 'csharp' : 'html';
        const rawTpl = String(node.template || '');
        const initialHtml = isTemplate
          ? tplLang === 'html'
            ? renderMustache(rawTpl, { payload: '', topic: String(node.topic || '') })
            : '<div style="font-family:system-ui,sans-serif;padding:14px;color:#94a3b8;font-size:12px;">Waiting for incoming message to render C# template via dotnet SDK...</div>'
          : undefined;
        const allowedMediaTypes = new Set(['auto', 'image', 'gif', 'video', 'audio', 'svg', 'pdf']);
        const rawMediaType = String(node.mediaType || 'auto');
        const fitVal = node.fit === 'cover' || node.fit === 'fill' ? node.fit : 'contain';
        const rawSeverity = String(node.severity || 'info');
        const severityVal: 'info' | 'success' | 'warning' | 'error' =
          rawSeverity === 'success' || rawSeverity === 'warning' || rawSeverity === 'error'
            ? rawSeverity
            : 'info';
        const parsedOpts = isOptions ? parseDashboardOptions(node.options) : undefined;
        const isArrayWidget =
          node.type === 'ui_table' ||
          node.type === 'ui_donut' ||
          node.type === 'ui_ranked_bars' ||
          node.type === 'ui_alerts' ||
          node.type === 'ui_timeline' ||
          node.type === 'ui_map';
        const initialVal: unknown =
          node.type === 'ui_switch'
            ? false
            : isArrayWidget
            ? []
            : node.type === 'ui_numeric' || node.type === 'ui_slider' || node.type === 'ui_ring'
            ? Number(node.min ?? 0)
            : node.type === 'ui_colour_picker'
            ? String(node.color || '#1de982')
            : node.type === 'ui_button_group' && parsedOpts?.length
            ? parsedOpts[0].value
            : null;
        this.dashboardWidgets.set(node.id, {
          nodeId: node.id,
          type: node.type,
          label: String(node.label || node.name || node.type),
          group: String(node.group || 'Overview'),
          tabId: String(node.z || ''),
          unit: node.unit ? String(node.unit) : undefined,
          min: node.min !== undefined ? Number(node.min) : 0,
          max: node.max !== undefined ? Number(node.max) : 100,
          step: node.step !== undefined ? Number(node.step) : 1,
          value: initialVal,
          history: node.type === 'ui_chart' ? [] : undefined,
          html: initialHtml,
          templateLanguage: isTemplate ? tplLang : undefined,
          height: isTemplate
            ? Math.max(80, Math.min(900, Number(node.height) || 220))
            : isMedia
            ? Math.max(100, Math.min(900, Number(node.height) || 260))
            : isTable
            ? Math.max(120, Math.min(900, Number(node.height) || 280))
            : undefined,
          color: node.color ? String(node.color) : undefined,
          trend: node.trend ? String(node.trend) : undefined,
          trendDir:
            node.trendDir === 'up' || node.trendDir === 'down' || node.trendDir === 'flat'
              ? node.trendDir
              : undefined,
          subtitle: node.subtitle ? String(node.subtitle) : undefined,
          buttonLabel: node.buttonLabel ? String(node.buttonLabel) : undefined,
          statusLabel: node.statusLabel ? String(node.statusLabel) : undefined,
          mediaUrl: isMedia ? String(node.source || '').trim() || undefined : undefined,
          mediaType: isMedia
            ? ((allowedMediaTypes.has(rawMediaType) ? rawMediaType : 'auto') as
                | 'auto'
                | 'image'
                | 'gif'
                | 'video'
                | 'audio'
                | 'svg'
                | 'pdf')
            : undefined,
          fit: isMedia ? fitVal : undefined,
          controls: isMedia ? node.controls !== false : undefined,
          autoplay: isMedia ? Boolean(node.autoplay) : undefined,
          loop: isMedia ? Boolean(node.loop) : undefined,
          muted: isMedia ? node.muted !== false : undefined,
          caption: isMedia && node.caption ? String(node.caption) : undefined,
          options: parsedOpts,
          formFields: isForm ? parseDashboardFormFields(node.formFields) : undefined,
          submitLabel: isForm ? String(node.submitLabel || 'Submit') : undefined,
          cancelLabel: isForm ? String(node.cancelLabel || 'Reset') : undefined,
          placeholder: node.placeholder ? String(node.placeholder) : undefined,
          inputType: node.inputType ? String(node.inputType) : undefined,
          pageSize: isTable ? Math.max(1, Math.min(200, Number(node.pageSize) || 10)) : undefined,
          searchable: isTable ? node.searchable !== false : undefined,
          showExport: isTable ? node.showExport !== false : undefined,
          columns: isTable ? parseDashboardColumns(node.columns) : undefined,
          severity: isToast ? severityVal : undefined,
        });
      }

      if (!startRuntime) continue;

      // HTTP In endpoints (user-defined URL path required)
      if (node.type === 'http in') {
        const rawUrl = String(node.url || '').trim();
        if (!rawUrl) {
          this.setNodeStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set URL path' });
        } else {
          const normPath = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
          this.httpEndpoints.push({
            method: String(node.method || 'get').toUpperCase(),
            path: normPath,
            nodeId: node.id,
            tabName: this.tabs.get(String(node.z || ''))?.label || 'Flow',
          });
          this.setNodeStatus(node.id, { fill: 'green', shape: 'ring', text: `${String(node.method || 'get').toUpperCase()} /http${normPath}` });
        }
      }

      // MQTT In subscriptions (real user-defined external broker)
      if (node.type === 'mqtt in') {
        const brokerRaw = this.getNormalizedBroker(node);
        const pattern = String(node.topic || '').trim();
        if (!brokerRaw || !pattern) {
          this.setNodeStatus(node.id, {
            fill: 'yellow',
            shape: 'ring',
            text: !brokerRaw ? 'set broker URL' : 'set topic',
          });
        } else {
          try {
            const { key, client } = this.getOrCreateMqttClient(node, brokerRaw);
            const qos = this.parseQos(node.qos);
            this.mqttInSubs.push({
              clientKey: key,
              nodeId: node.id,
              pattern,
              datatype: String(node.datatype || 'auto'),
            });
            this.mqttActiveTopics.add(pattern);
            client.subscribe(pattern, { qos }, (err) => {
              if (err) {
                this.emitError(node, err);
              } else {
                this.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: `sub: ${pattern.slice(0, 22)}` });
              }
            });
          } catch (err) {
            this.emitError(node, err as Error);
          }
        }
      }

      // MQTT Out pre-connect (real user-defined external broker)
      if (node.type === 'mqtt out') {
        const brokerRaw = this.getNormalizedBroker(node);
        if (!brokerRaw) {
          this.setNodeStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set broker URL' });
        } else {
          try {
            this.getOrCreateMqttClient(node, brokerRaw);
          } catch (err) {
            this.emitError(node, err as Error);
          }
        }
      }

      // WebSocket In / Out (user-defined external URL or custom server path)
      if (node.type === 'websocket in' || node.type === 'websocket out') {
        const mode = this.getWsMode(node);
        if (mode === 'server') {
          const normPath = this.normalizeWsServerPath(node.path);
          if (!normPath) {
            this.setNodeStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set server path' });
          } else {
            this.wsServerPaths.add(normPath);
            this.setNodeStatus(node.id, {
              fill: 'green',
              shape: 'ring',
              text: node.type === 'websocket in' ? `listen: ${normPath}` : `server: ${normPath}`,
            });
          }
        } else {
          const rawUrl = String(node.url || '').trim();
          if (!rawUrl) {
            this.setNodeStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set ws:// URL' });
          } else {
            try {
              this.getOrCreateWsClient(node, rawUrl);
            } catch (err) {
              this.emitError(node, err as Error);
            }
          }
        }
      }

      // Industrial communication protocol nodes (100% user-defined)
      if (INDUSTRIAL_NODE_TYPES.has(node.type)) {
        this.industrial.initNode(node);
      }

      // SQL database and SMTP/IMAP email nodes (100% user-defined)
      if (INTEGRATION_NODE_TYPES.has(node.type)) {
        this.integrations.initNode(node);
      }

      // Inject timers
      if (node.type === 'inject') {
        if (node.once) {
          const delayMs = Math.max(50, Number(node.onceDelay || 0.1) * 1000);
          const t = setTimeout(() => {
            this.timers.delete(t);
            if (this.running) this.triggerInject(node.id);
          }, delayMs);
          this.timers.add(t);
        }
        const repeatSec = Number(node.repeat);
        if (!Number.isNaN(repeatSec) && repeatSec >= 0.2) {
          const t = setInterval(() => {
            if (this.running) this.triggerInject(node.id);
          }, repeatSec * 1000);
          this.timers.add(t);
        }
      }

      // Function initialize hook
      if (node.type === 'function' && typeof node.initialize === 'string' && node.initialize.trim()) {
        this.runFunctionCode(node, node.initialize, { _msgid: generateId(), payload: null }, 'init');
      }

      // Custom npm-installed Node-RED nodes
      const customCtor = this.npmManager.getConstructor(node.type);
      if (customCtor) {
        try {
          const instance = new EventEmitter() as RedNodeInstance;
          customCtor.call(instance, node);
          this.customInstances.set(node.id, instance);
        } catch (err) {
          this.emitError(node, err as Error);
        }
      }
    }

    const snap = this.getSnapshot();
    this.broadcast({ type: 'palette:updated', data: this.getPalette() });
    this.broadcast({ type: 'flows:deployed', data: snap });
    this.broadcast({ type: 'runtime:state', data: snap });
    return snap;
  }

  private initRedNodeInstance(nodeObj: Record<string, unknown>, config: Record<string, unknown>): void {
    const emitter = nodeObj as unknown as RedNodeInstance;
    emitter.id = String(config.id || generateId());
    emitter.type = String(config.type || 'unknown');
    emitter.name = config.name ? String(config.name) : undefined;
    emitter.z = config.z ? String(config.z) : undefined;
    emitter.wires = Array.isArray(config.wires) ? (config.wires as string[][]) : [];

    emitter.send = (msg: unknown) => {
      const flowNode = this.activeNodes.get(emitter.id);
      if (!flowNode) return;
      this.sendFromNode(flowNode, msg);
    };
    emitter.status = (st: unknown) => {
      this.setNodeStatus(emitter.id, (st || {}) as NodeStatus);
    };
    emitter.log = (m: unknown) => this.pushDebug(this.activeNodes.get(emitter.id), m, 'log', 'payload');
    emitter.warn = (m: unknown) => this.pushDebug(this.activeNodes.get(emitter.id), m, 'warn', 'payload');
    emitter.error = (err: unknown, msg?: unknown) => {
      const flowNode = this.activeNodes.get(emitter.id);
      if (flowNode) this.emitError(flowNode, err, msg as Record<string, unknown> | undefined);
    };
    emitter.debug = () => {};
    emitter.trace = () => {};
    emitter.receive = (msg?: unknown) => {
      emitter.emit('input', msg || {}, () => {}, () => {});
    };
    emitter.context = () => this.makeContextApi(emitter.id, emitter.z || '');
    emitter.close = async () => {
      emitter.emit('close');
    };
  }

  private makeContextApi(nodeId: string, tabId: string) {
    const ensure = (store: Record<string, Record<string, unknown>>, k: string) => {
      if (!store[k]) store[k] = {};
      return store[k];
    };
    return {
      get: (key: string) => getObjectProperty(ensure(this.nodeContext, nodeId), key),
      set: (key: string, val: unknown) => {
        setObjectProperty(ensure(this.nodeContext, nodeId), key, val);
        this.broadcast({ type: 'context:update', data: this.getContextSnapshot() });
      },
      keys: () => Object.keys(ensure(this.nodeContext, nodeId)),
      flow: {
        get: (key: string) => getObjectProperty(ensure(this.flowContext, tabId), key),
        set: (key: string, val: unknown) => {
          setObjectProperty(ensure(this.flowContext, tabId), key, val);
          this.scheduleContextSave();
          this.broadcast({ type: 'context:update', data: this.getContextSnapshot() });
        },
        keys: () => Object.keys(ensure(this.flowContext, tabId)),
      },
      global: {
        get: (key: string) => getObjectProperty(this.getMergedGlobalContext(), key),
        set: (key: string, val: unknown) => {
          const rootKey = String(key || '').split('.')[0];
          if (rootKey === 'rtc' || rootKey === 'system' || rootKey === 'app') return;
          setObjectProperty(this.globalContext, key, val);
          this.scheduleContextSave();
          this.broadcast({ type: 'context:update', data: this.getContextSnapshot() });
        },
        keys: () => Object.keys(this.getMergedGlobalContext()),
      },
    };
  }

  private setNodeStatus(nodeId: string, status: NodeStatus): void {
    if (!status || (status.text === undefined && status.fill === undefined)) {
      this.nodeStatuses.delete(nodeId);
    } else {
      this.nodeStatuses.set(nodeId, status);
    }
    this.broadcast({ type: 'status', data: { nodeId, status } });

    const srcNode = this.activeNodes.get(nodeId);
    if (srcNode?.z) {
      for (const n of this.activeNodes.values()) {
        if (n.type === 'status' && n.z === srcNode.z) {
          this.sendFromNode(n, {
            _msgid: generateId(),
            status,
            source: { id: srcNode.id, type: srcNode.type, name: srcNode.name || '' },
          });
        }
      }
    }
  }

  private pushDebug(
    node: FlowNode | undefined,
    payload: unknown,
    level: 'log' | 'warn' | 'error',
    property: string,
    rawMsg?: Record<string, unknown>,
  ): void {
    const tab = node?.z ? this.tabs.get(node.z) : undefined;
    const entry: DebugMessage = {
      id: generateId(),
      nodeId: node?.id || 'runtime',
      nodeName: node?.name || node?.type || 'Runtime',
      nodeType: node?.type || 'runtime',
      tabId: node?.z || '',
      tabName: tab?.label || 'Flow',
      topic: rawMsg?.topic ? String(rawMsg.topic) : undefined,
      property,
      payload: this.safeSerialize(payload),
      payloadType: Array.isArray(payload) ? `array[${payload.length}]` : payload === null ? 'null' : typeof payload,
      timestamp: new Date().toISOString(),
      level,
      rawMsg: rawMsg ? (this.safeSerialize(rawMsg) as Record<string, unknown>) : undefined,
    };
    this.debugHistory.unshift(entry);
    if (this.debugHistory.length > 250) this.debugHistory.length = 250;
    this.broadcast({ type: 'debug', data: entry });
  }

  private safeSerialize(value: unknown): unknown {
    try {
      const seen = new WeakSet();
      return JSON.parse(
        JSON.stringify(value, (key, val) => {
          if (key === 'req' || key === 'res') return '[HTTP Handle]';
          if (typeof val === 'bigint') return val.toString();
          if (Buffer.isBuffer(val)) return `Buffer(${val.length})`;
          if (val && typeof val === 'object') {
            if (seen.has(val)) return '[Circular]';
            seen.add(val);
          }
          return val;
        }),
      );
    } catch {
      return String(value);
    }
  }

  private emitError(node: FlowNode, err: unknown, msg?: Record<string, unknown>): void {
    const errMsg = err instanceof Error ? err.message : String(err);
    this.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: errMsg.slice(0, 32) });

    let caught = false;
    for (const candidate of this.activeNodes.values()) {
      if (candidate.type === 'catch' && candidate.z === node.z) {
        caught = true;
        const outMsg = msg ? cloneMessage(msg) : { _msgid: generateId() };
        outMsg.error = {
          message: errMsg,
          source: { id: node.id, type: node.type, name: node.name || '' },
        };
        this.sendFromNode(candidate, outMsg);
      }
    }
    if (!caught) {
      this.pushDebug(node, errMsg, 'error', 'error', msg);
    }
  }

  private evaluateTypedValue(
    rawVal: unknown,
    rawType: string,
    node: FlowNode,
    msg: Record<string, unknown>,
  ): unknown {
    const t = rawType || 'str';
    if (t === 'date') return Date.now();
    if (t === 'str') return rawVal === undefined ? '' : String(rawVal);
    if (t === 'num') return Number(rawVal);
    if (t === 'bool') return rawVal === true || rawVal === 'true';
    if (t === 'json') {
      if (typeof rawVal === 'object') return rawVal;
      try {
        return JSON.parse(String(rawVal || '{}'));
      } catch {
        return rawVal;
      }
    }
    if (t === 're') return new RegExp(String(rawVal || ''));
    if (t === 'env') return process.env[String(rawVal || '')] || '';
    if (t === 'msg') return getObjectProperty(msg, String(rawVal || 'payload'));
    if (t === 'flow') return getObjectProperty(this.flowContext[node.z || ''] || {}, String(rawVal || ''));
    if (t === 'global') return getObjectProperty(this.getMergedGlobalContext(), String(rawVal || ''));
    if (t === 'bin') return Buffer.from(String(rawVal || ''));
    return rawVal;
  }

  private resolveDynamicFilePath(
    node: FlowNode,
    msg: Record<string, unknown>,
  ): string {
    const opts =
      msg.options && typeof msg.options === 'object'
        ? (msg.options as Record<string, unknown>)
        : undefined;
    const rawFromMsg =
      opts && opts.filename !== undefined && String(opts.filename).trim()
        ? String(opts.filename)
        : msg.filename !== undefined && String(msg.filename).trim()
        ? String(msg.filename)
        : '';

    const rawVal = node.filename !== undefined ? String(node.filename) : '';
    const fType = String(node.filenameType || 'str');

    let resolvedStr = '';
    if (rawVal.trim()) {
      if (fType === 'str') {
        resolvedStr = rawVal;
      } else {
        const evaluated = this.evaluateTypedValue(rawVal, fType, node, msg);
        resolvedStr = evaluated !== undefined && evaluated !== null ? String(evaluated) : '';
      }
    }
    if (!resolvedStr.trim()) {
      resolvedStr = rawFromMsg;
    }

    // Interpolate {{msg.x}}, {{flow.x}}, {{global.x}}, {{env.X}}, {{date}}
    if (resolvedStr.includes('{{')) {
      resolvedStr = resolvedStr.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, expr: string) => {
        const key = expr.trim();
        if (key === 'date') return new Date().toISOString().slice(0, 10);
        if (key === 'timestamp') return String(Date.now());
        if (key.startsWith('msg.')) {
          const v = getObjectProperty(msg, key.slice(4));
          return v === undefined || v === null ? '' : String(v);
        }
        if (key.startsWith('flow.')) {
          const v = getObjectProperty(this.flowContext[node.z || ''] || {}, key.slice(5));
          return v === undefined || v === null ? '' : String(v);
        }
        if (key.startsWith('global.')) {
          const v = getObjectProperty(this.getMergedGlobalContext(), key.slice(7));
          return v === undefined || v === null ? '' : String(v);
        }
        if (key.startsWith('env.')) {
          return process.env[key.slice(4)] || '';
        }
        const fallback = getObjectProperty(msg, key);
        return fallback === undefined || fallback === null ? '' : String(fallback);
      });
    }

    return resolvedStr.trim();
  }

  public triggerInject(nodeId: string, customPayload?: unknown): boolean {
    const node = this.activeNodes.get(nodeId);
    if (!node || !this.running) return false;
    const msg: Record<string, unknown> = { _msgid: generateId() };
    if (customPayload !== undefined) {
      msg.payload = customPayload;
    } else if (node.type === 'inject' || node.type === 'ui_button') {
      msg.payload = this.evaluateTypedValue(
        node.payload,
        String(node.payloadType || 'date'),
        node,
        msg,
      );
      if (node.topic) msg.topic = String(node.topic);
      if (Array.isArray(node.props)) {
        for (const p of node.props as Array<{ p: string; v?: unknown; vt?: string }>) {
          if (p.p === 'payload' || p.p === 'topic') continue;
          if (p.v !== undefined) {
            setObjectProperty(msg, p.p, this.evaluateTypedValue(p.v, p.vt || 'str', node, msg));
          }
        }
      }
    }
    this.sendFromNode(node, msg);
    return true;
  }

  public toggleDebugActive(nodeId: string): boolean {
    const node = this.flows.find((n) => n.id === nodeId);
    if (!node) return false;
    const next = !(node.active !== false);
    node.active = next;
    const activeNode = this.activeNodes.get(nodeId);
    if (activeNode) activeNode.active = next;
    saveFlowsToDisk(this.flows);
    return next;
  }

  public triggerDashboardSwitch(nodeId: string, value: boolean): boolean {
    const node = this.activeNodes.get(nodeId);
    if (!node || node.type !== 'ui_switch') return false;
    const widget = this.dashboardWidgets.get(nodeId);
    if (widget) {
      widget.value = value;
      widget.updatedAt = new Date().toISOString();
      this.broadcast({ type: 'dashboard:update', data: widget });
    }
    this.sendFromNode(node, {
      _msgid: generateId(),
      topic: String(node.topic || 'ui/switch'),
      payload: value,
    });
    return true;
  }

  public triggerDashboardTemplate(nodeId: string, payload: unknown): boolean {
    const node = this.activeNodes.get(nodeId);
    if (!node || node.type !== 'ui_template') return false;
    this.sendFromNode(node, {
      _msgid: generateId(),
      topic: String(node.topic || 'ui/template'),
      payload,
    });
    return true;
  }

  public triggerDashboardAction(nodeId: string, payload: unknown, event?: string): boolean {
    const node = this.activeNodes.get(nodeId);
    if (!node) return false;
    const allowed = new Set([
      'ui_table',
      'ui_form',
      'ui_dropdown',
      'ui_numeric',
      'ui_slider',
      'ui_text_input',
      'ui_date_picker',
      'ui_colour_picker',
      'ui_button_group',
    ]);
    if (!allowed.has(node.type)) return false;
    const widget = this.dashboardWidgets.get(nodeId);
    if (widget && node.type !== 'ui_table' && node.type !== 'ui_form') {
      widget.value = payload;
      widget.updatedAt = new Date().toISOString();
      this.broadcast({ type: 'dashboard:update', data: widget });
    }
    const msg: Record<string, unknown> = {
      _msgid: generateId(),
      topic: String(node.topic || node.type.replace('_', '/')),
      payload,
    };
    if (event) msg.event = event;
    this.sendFromNode(node, msg);
    return true;
  }

  private async renderCSharpTemplate(node: FlowNode, msg: Record<string, unknown>, code: string): Promise<string> {
    if (!code.trim()) throw new Error('C# template code is empty');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-uitpl-'));
    try {
      const csFile = path.join(tmpDir, 'Program.cs');
      const csproj = path.join(tmpDir, 'FlowTemplate.csproj');
      fs.writeFileSync(csFile, code, 'utf8');
      fs.writeFileSync(
        csproj,
        `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net8.0</TargetFramework>
    <ImplicitUsings>enable</ImplicitUsings>
    <Nullable>disable</Nullable>
  </PropertyGroup>
</Project>`,
        'utf8',
      );
      const res = await this.runChildProcess(['dotnet'], ['run', '--nologo', '--project', csproj], {
        cwd: tmpDir,
        stdin: JSON.stringify(msg),
        timeoutMs: 15000,
        maxBytes: 512 * 1024,
      });
      if (!res.ok) {
        throw new Error(res.stderr?.trim() || 'C# template execution failed (requires dotnet SDK locally)');
      }
      return res.stdout || '';
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup failure
      }
    }
  }

  public handleHttpRequest(req: express.Request, res: express.Response): void {
    const method = req.method.toUpperCase();
    const reqPath = req.path.startsWith('/') ? req.path : `/${req.path}`;
    const match = this.httpEndpoints.find(
      (ep) => ep.method === method && ep.path === reqPath,
    );
    if (!match) {
      res.status(404).json({
        error: `No active "http in" node matches ${method} /http${reqPath}`,
        endpoints: this.httpEndpoints.map((e) => `${e.method} /http${e.path}`),
      });
      return;
    }
    const node = this.activeNodes.get(match.nodeId);
    if (!node) {
      res.status(404).json({ error: 'Node not active' });
      return;
    }
    const corrId = generateId();
    const timer = setTimeout(() => {
      if (this.pendingHttp.has(corrId)) {
        this.pendingHttp.delete(corrId);
        if (!res.headersSent) res.status(504).json({ error: 'HTTP flow timed out waiting for http response node' });
      }
    }, 15000);
    this.pendingHttp.set(corrId, { res, timer });
    res.on('close', () => {
      if (this.pendingHttp.has(corrId)) {
        clearTimeout(timer);
        this.pendingHttp.delete(corrId);
      }
    });

    const defaultHeaders = this.parseHeadersObject(node.headers);
    if (Object.keys(defaultHeaders).length > 0 && !res.headersSent) {
      for (const [k, v] of Object.entries(defaultHeaders)) {
        const key = k.trim();
        if (!key) continue;
        try {
          res.setHeader(key, String(v));
        } catch {
          // ignore invalid custom header name/value
        }
      }
    }

    const msg: Record<string, unknown> = {
      _msgid: generateId(),
      _msgid_ref: corrId,
      payload: method === 'GET' || method === 'DELETE' ? req.query : req.body,
      req: {
        method,
        path: reqPath,
        query: req.query,
        params: req.params,
        headers: req.headers,
        body: req.body,
      },
      res: { _corrId: corrId },
    };
    this.sendFromNode(node, msg);
  }

  public handleWebhookRequest(req: express.Request & { rawBody?: string }, res: express.Response): void {
    this.integrations.handleWebhookRequest(req, res);
  }

  public handleMcpRequest(req: express.Request, res: express.Response): Promise<void> {
    return this.integrations.handleMcpRequest(req, res);
  }

  public hasWsServerPath(pathname: string): boolean {
    return this.wsServerPaths.has(pathname);
  }

  private parseHeadersObject(raw: unknown): Record<string, string> {
    if (!raw) return {};
    let obj: unknown = raw;
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed) return {};
      try {
        obj = JSON.parse(trimmed);
      } catch {
        return {};
      }
    }
    if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (v !== undefined && v !== null && k.trim()) {
        out[k] = String(v);
      }
    }
    return out;
  }

  private parseQos(raw: unknown): 0 | 1 | 2 {
    const n = Number(raw);
    if (n === 1) return 1;
    if (n === 2) return 2;
    return 0;
  }

  private getNormalizedBroker(node: FlowNode): string {
    const raw = String(node.broker || '').trim();
    if (!raw || raw === 'local-broker') return '';
    return raw;
  }

  private getWsMode(node: FlowNode): 'client' | 'server' {
    if (node.mode === 'server') return 'server';
    if (node.mode === 'client') return 'client';
    // Legacy saved nodes that only have `path` set without `url`
    if (!String(node.url || '').trim() && String(node.path || '').trim()) return 'server';
    return 'client';
  }

  private normalizeWsServerPath(raw: unknown): string {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    const norm = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    if (norm === '/ws' || norm.startsWith('/api/') || norm.startsWith('/http/') || norm === '/api' || norm === '/http') {
      return '';
    }
    return norm;
  }

  private getOrCreateMqttClient(node: FlowNode, brokerRaw: string): { key: string; client: MqttClient } {
    const parsed = validateMqttUrl(brokerRaw);
    const portNum = node.port !== undefined && String(node.port).trim() !== '' ? Number(node.port) : undefined;
    if (portNum !== undefined && !Number.isNaN(portNum) && portNum > 0 && portNum <= 65535) {
      parsed.port = String(portNum);
    }
    const clientId = String(node.clientid || '').trim() || `nodesyntax_${node.id.slice(0, 8)}_${generateId().slice(0, 6)}`;
    const username = String(node.username || '').trim();
    const password = String(node.password || '');
    const keepalive = Math.max(5, Math.min(3600, Number(node.keepalive ?? 60) || 60));
    const clean = node.cleansession !== false;

    const rawKey = `${parsed.toString()}|${clientId}|${username}|${password}|${keepalive}|${clean}`;
    const key = crypto.createHash('sha256').update(rawKey).digest('hex');

    let nodes = this.mqttClientNodes.get(key);
    if (!nodes) {
      nodes = new Set();
      this.mqttClientNodes.set(key, nodes);
    }
    nodes.add(node.id);

    const existing = this.mqttClients.get(key);
    if (existing) {
      this.setNodeStatus(
        node.id,
        existing.connected
          ? { fill: 'green', shape: 'dot', text: 'connected' }
          : { fill: 'yellow', shape: 'ring', text: 'connecting' },
      );
      return { key, client: existing };
    }

    this.setNodeStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'connecting' });
    const client = mqtt.connect(parsed.toString(), {
      clientId,
      username: username || undefined,
      password: password || undefined,
      keepalive,
      clean,
      reconnectPeriod: 5000,
      connectTimeout: 10000,
    });

    const updateAll = (status: NodeStatus) => {
      const set = this.mqttClientNodes.get(key);
      if (!set) return;
      for (const nid of set) {
        if (this.activeNodes.has(nid)) this.setNodeStatus(nid, status);
      }
    };

    client.on('connect', () => {
      updateAll({ fill: 'green', shape: 'dot', text: 'connected' });
    });
    client.on('reconnect', () => {
      updateAll({ fill: 'yellow', shape: 'ring', text: 'reconnecting' });
    });
    client.on('close', () => {
      if (this.running && this.mqttClients.has(key)) {
        updateAll({ fill: 'red', shape: 'ring', text: 'disconnected' });
      }
    });
    client.on('error', (err) => {
      const msg = err?.message || 'MQTT error';
      updateAll({ fill: 'red', shape: 'ring', text: msg.slice(0, 32) });
      const firstId = this.mqttClientNodes.get(key)?.values().next().value;
      const refNode = firstId ? this.activeNodes.get(firstId) : undefined;
      if (refNode) this.pushDebug(refNode, `MQTT error: ${msg}`, 'error', 'error');
    });
    client.on('message', (receivedTopic, buf, packet) => {
      if (!this.running) return;
      for (const sub of this.mqttInSubs) {
        if (sub.clientKey !== key) continue;
        if (!mqttTopicMatch(sub.pattern, receivedTopic)) continue;
        const subNode = this.activeNodes.get(sub.nodeId);
        if (!subNode) continue;
        const text = buf.toString('utf8');
        let payload: unknown = text;
        if (sub.datatype === 'json') {
          try {
            payload = JSON.parse(text);
          } catch {
            // keep utf8 string
          }
        } else if (sub.datatype === 'auto') {
          try {
            payload = JSON.parse(text);
          } catch {
            payload = text;
          }
        }
        this.sendFromNode(subNode, {
          _msgid: generateId(),
          topic: receivedTopic,
          payload,
          qos: packet?.qos ?? 0,
          retain: Boolean(packet?.retain),
        });
      }
    });

    this.mqttClients.set(key, client);
    return { key, client };
  }

  private getOrCreateWsClient(node: FlowNode, rawUrl: string): WebSocket {
    const parsed = validateWsUrl(rawUrl);
    const protocols = String(node.protocols || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const key = `${parsed.toString()}|${protocols.join(',')}`;

    let nodes = this.wsClientNodes.get(key);
    if (!nodes) {
      nodes = new Set();
      this.wsClientNodes.set(key, nodes);
    }
    nodes.add(node.id);

    const existing = this.wsClients.get(key);
    if (existing && (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)) {
      this.setNodeStatus(
        node.id,
        existing.readyState === WebSocket.OPEN
          ? { fill: 'green', shape: 'dot', text: 'connected' }
          : { fill: 'yellow', shape: 'ring', text: 'connecting' },
      );
      return existing;
    }

    this.setNodeStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'connecting' });
    const ws = protocols.length > 0 ? new WebSocket(parsed.toString(), protocols) : new WebSocket(parsed.toString());

    const updateAll = (status: NodeStatus) => {
      const set = this.wsClientNodes.get(key);
      if (!set) return;
      for (const nid of set) {
        if (this.activeNodes.has(nid)) this.setNodeStatus(nid, status);
      }
    };

    ws.on('open', () => {
      updateAll({ fill: 'green', shape: 'dot', text: 'connected' });
    });
    ws.on('message', (raw) => {
      if (!this.running) return;
      const text = raw.toString('utf8');
      let parsedData: unknown = text;
      try {
        parsedData = JSON.parse(text);
      } catch {
        // keep text
      }
      const set = this.wsClientNodes.get(key);
      if (!set) return;
      for (const nid of set) {
        const target = this.activeNodes.get(nid);
        if (!target || target.type !== 'websocket in') continue;
        if (target.wholemsg && parsedData && typeof parsedData === 'object' && !Array.isArray(parsedData)) {
          this.sendFromNode(target, { ...(parsedData as Record<string, unknown>), _msgid: generateId() });
        } else {
          this.sendFromNode(target, {
            _msgid: generateId(),
            payload: parsedData,
            topic: parsed.toString(),
          });
        }
      }
    });
    ws.on('error', (err) => {
      const msg = err?.message || 'WebSocket error';
      updateAll({ fill: 'red', shape: 'ring', text: msg.slice(0, 32) });
      const firstId = this.wsClientNodes.get(key)?.values().next().value;
      const refNode = firstId ? this.activeNodes.get(firstId) : undefined;
      if (refNode) this.pushDebug(refNode, `WebSocket error: ${msg}`, 'error', 'error');
    });
    ws.on('close', () => {
      if (this.running && this.wsClients.get(key) === ws) {
        updateAll({ fill: 'red', shape: 'ring', text: 'disconnected' });
      }
    });

    this.wsClients.set(key, ws);
    return ws;
  }

  public handleWsFlowMessage(wsPath: string, data: unknown): void {
    for (const node of this.activeNodes.values()) {
      if (node.type !== 'websocket in') continue;
      if (this.getWsMode(node) !== 'server') continue;
      const normPath = this.normalizeWsServerPath(node.path);
      if (normPath && normPath === wsPath) {
        if (node.wholemsg && data && typeof data === 'object' && !Array.isArray(data)) {
          this.sendFromNode(node, { ...(data as Record<string, unknown>), _msgid: generateId() });
        } else {
          this.sendFromNode(node, {
            _msgid: generateId(),
            payload: data,
            topic: wsPath,
          });
        }
      }
    }
  }

  private static readonly TRIGGER_NODE_TYPES = new Set([
    'inject',
    'http in',
    'mqtt in',
    'websocket in',
    'ui_button',
    'ui_switch',
    'ui_template',
    'ui_table',
    'ui_form',
    'ui_dropdown',
    'ui_numeric',
    'ui_slider',
    'ui_text_input',
    'ui_date_picker',
    'ui_colour_picker',
    'ui_button_group',
    'catch',
    'status',
    'complete',
    ...INDUSTRIAL_TRIGGER_TYPES,
  ]);

  private sendFromNode(node: FlowNode, output: unknown): void {
    if (!output || !this.running) return;
    if (FlowEngine.TRIGGER_NODE_TYPES.has(node.type)) {
      this.broadcast({ type: 'node:pulse', data: { nodeId: node.id } });
    }
    const wires = node.wires || [];
    const outputList = Array.isArray(output) ? output : [output];

    outputList.forEach((portVal, portIdx) => {
      if (!portVal) return;
      const msgs = Array.isArray(portVal) ? portVal : [portVal];
      const targets = wires[portIdx] || [];
      for (const msg of msgs) {
        if (!msg || typeof msg !== 'object') continue;
        targets.forEach((targetId, targetIdx) => {
          const toSend = targetIdx === 0 ? (msg as Record<string, unknown>) : cloneMessage(msg as Record<string, unknown>);
          this.broadcast({
            type: 'wire:pulse',
            data: { from: node.id, to: targetId, port: portIdx },
          });
          setImmediate(() => this.deliverToNode(targetId, toSend));
        });
      }
    });
  }

  private async deliverToNode(nodeId: string, msg: Record<string, unknown>): Promise<void> {
    if (!this.running) return;
    const node = this.activeNodes.get(nodeId);
    if (!node) return;
    if (!msg._msgid) msg._msgid = generateId();
    this.broadcast({ type: 'node:pulse', data: { nodeId: node.id } });

    try {
      // Custom npm node?
      const customInstance = this.customInstances.get(node.id);
      if (customInstance) {
        customInstance.emit(
          'input',
          msg,
          (out: unknown) => this.sendFromNode(node, out),
          (err?: Error) => {
            if (err) this.emitError(node, err, msg);
          },
        );
        return;
      }

      // Subflow instance?
      if (node.type.startsWith('subflow:')) {
        const sfId = node.type.slice('subflow:'.length);
        const sf = this.subflows.get(sfId);
        if (sf && sf.in?.[0]?.wires) {
          for (const w of sf.in[0].wires) {
            await this.deliverToNode(w.id, msg);
          }
        }
        return;
      }

      // Industrial protocol nodes
      if (INDUSTRIAL_NODE_TYPES.has(node.type)) {
        await this.industrial.handleMessage(node, msg);
        return;
      }

      // SQL database and SMTP/IMAP email nodes
      if (INTEGRATION_NODE_TYPES.has(node.type)) {
        await this.integrations.handleMessage(node, msg);
        return;
      }

      switch (node.type) {
        case 'debug': {
          if (node.active === false) return;
          const prop = node.targetType === 'full' ? 'full' : String(node.complete === 'false' || !node.complete ? 'payload' : node.complete);
          const val = prop === 'full' ? msg : getObjectProperty(msg, prop);
          if (node.tosidebar !== false) this.pushDebug(node, val, 'log', prop, msg);
          if (node.tostatus) {
            this.setNodeStatus(node.id, {
              fill: 'grey',
              shape: 'dot',
              text: ensureString(val).slice(0, 32),
            });
          }
          if (node.console) console.log(`[DEBUG ${node.name || node.id}]`, val);
          break;
        }

        case 'junction': {
          this.sendFromNode(node, msg);
          break;
        }

        case 'link out': {
          if (node.mode === 'return' && typeof msg._linkCallId === 'string') {
            const pending = this.pendingLinkCalls.get(msg._linkCallId);
            if (pending) {
              clearTimeout(pending.timer);
              this.pendingLinkCalls.delete(msg._linkCallId);
              delete msg._linkCallId;
              const caller = this.activeNodes.get(pending.callerId);
              if (caller) this.sendFromNode(caller, msg);
            }
          } else if (Array.isArray(node.links)) {
            for (const targetId of node.links as string[]) {
              await this.deliverToNode(targetId, cloneMessage(msg));
            }
          }
          break;
        }

        case 'link in': {
          this.sendFromNode(node, msg);
          break;
        }

        case 'link call': {
          const links = Array.isArray(node.links) ? (node.links as string[]) : [];
          if (links.length === 0) return;
          const callId = generateId();
          msg._linkCallId = callId;
          const timer = setTimeout(() => {
            if (this.pendingLinkCalls.has(callId)) {
              this.pendingLinkCalls.delete(callId);
              this.emitError(node, new Error('link call timeout'), msg);
            }
          }, Number(node.timeout || 30) * 1000);
          this.pendingLinkCalls.set(callId, { callerId: node.id, timer });
          await this.deliverToNode(links[0], msg);
          break;
        }

        case 'function': {
          this.runFunctionCode(node, String(node.func || 'return msg;'), msg, 'msg');
          break;
        }

        case 'powershell': {
          this.runPowerShellNode(node, msg);
          break;
        }

        case 'script': {
          void this.runScriptNode(node, msg);
          break;
        }

        case 'switch': {
          const val = this.evaluateTypedValue(
            String(node.property || 'payload'),
            String(node.propertyType || 'msg'),
            node,
            msg,
          );
          const rules = Array.isArray(node.rules)
            ? (node.rules as Array<{ t: string; v?: unknown; vt?: string; v2?: unknown; v2t?: string }>)
            : [];
          const checkAll = String(node.checkall) !== 'false';
          const outputs: Array<Record<string, unknown> | null> = rules.map(() => null);
          let matchedAny = false;

          for (let i = 0; i < rules.length; i++) {
            const rule = rules[i];
            if (rule.t === 'else') {
              if (!matchedAny) {
                outputs[i] = msg;
                matchedAny = true;
              }
              continue;
            }
            const rhs = rule.v !== undefined ? this.evaluateTypedValue(rule.v, rule.vt || 'str', node, msg) : undefined;
            const rhs2 = rule.v2 !== undefined ? this.evaluateTypedValue(rule.v2, rule.v2t || 'str', node, msg) : undefined;
            const pass = this.evalSwitchRule(rule.t, val, rhs, rhs2);
            if (pass) {
              outputs[i] = msg;
              matchedAny = true;
              if (!checkAll) break;
            }
          }
          this.sendFromNode(node, outputs);
          break;
        }

        case 'change': {
          const rules = Array.isArray(node.rules)
            ? (node.rules as Array<{
                t: string;
                p: string;
                pt?: string;
                to?: unknown;
                tot?: string;
                from?: string;
              }>)
            : [];
          const ctx = this.makeContextApi(node.id, node.z || '');
          for (const rule of rules) {
            const pt = rule.pt || 'msg';
            const getTarget = () => {
              if (pt === 'flow') return ctx.flow.get(rule.p);
              if (pt === 'global') return ctx.global.get(rule.p);
              return getObjectProperty(msg, rule.p);
            };
            const setTarget = (v: unknown) => {
              if (pt === 'flow') ctx.flow.set(rule.p, v);
              else if (pt === 'global') ctx.global.set(rule.p, v);
              else setObjectProperty(msg, rule.p, v);
            };
            if (rule.t === 'set') {
              setTarget(this.evaluateTypedValue(rule.to, rule.tot || 'str', node, msg));
            } else if (rule.t === 'delete') {
              if (pt === 'msg') deleteObjectProperty(msg, rule.p);
              else setTarget(undefined);
            } else if (rule.t === 'move') {
              const moved = getTarget();
              if (pt === 'msg') deleteObjectProperty(msg, rule.p);
              const dst = String(rule.to || 'payload');
              const dstT = rule.tot || 'msg';
              if (dstT === 'flow') ctx.flow.set(dst, moved);
              else if (dstT === 'global') ctx.global.set(dst, moved);
              else setObjectProperty(msg, dst, moved);
            } else if (rule.t === 'change') {
              const cur = ensureString(getTarget());
              const fromStr = String(rule.from || '');
              const toStr = ensureString(this.evaluateTypedValue(rule.to, rule.tot || 'str', node, msg));
              setTarget(cur.split(fromStr).join(toStr));
            }
          }
          this.sendFromNode(node, msg);
          break;
        }

        case 'range': {
          const prop = String(node.property || 'payload');
          const raw = Number(getObjectProperty(msg, prop));
          if (Number.isNaN(raw)) return;
          const minin = Number(node.minin ?? 0);
          const maxin = Number(node.maxin ?? 100);
          const minout = Number(node.minout ?? 0);
          const maxout = Number(node.maxout ?? 1);
          const spanIn = maxin - minin || 1;
          let value = ((raw - minin) / spanIn) * (maxout - minout) + minout;
          if (node.action === 'clamp') {
            const lo = Math.min(minout, maxout);
            const hi = Math.max(minout, maxout);
            value = Math.max(lo, Math.min(hi, value));
          } else if (node.action === 'roll') {
            const spanOut = maxout - minout || 1;
            value = ((((value - minout) % spanOut) + spanOut) % spanOut) + minout;
          }
          if (node.round) value = Math.round(value);
          setObjectProperty(msg, prop, value);
          this.sendFromNode(node, msg);
          break;
        }

        case 'template': {
          const view: Record<string, unknown> = {
            ...msg,
            flow: this.flowContext[node.z || ''] || {},
            global: this.getMergedGlobalContext(),
          };
          const rendered = renderMustache(String(node.template || ''), view);
          const field = String(node.field || 'payload');
          setObjectProperty(msg, field, node.output === 'json' ? JSON.parse(rendered) : rendered);
          this.sendFromNode(node, msg);
          break;
        }

        case 'delay': {
          const unitMul =
            node.timeoutUnits === 'minutes' ? 60000 : node.timeoutUnits === 'milliseconds' ? 1 : 1000;
          if (node.pauseType === 'rate') {
            const intervalMs =
              ((node.rateUnits === 'minute' ? 60000 : 1000) / Math.max(0.1, Number(node.rate || 1)));
            let dq = this.delayQueues.get(node.id);
            if (!dq) {
              dq = { queue: [], timer: null };
              this.delayQueues.set(node.id, dq);
            }
            if (!dq.timer) {
              this.sendFromNode(node, msg);
              dq.timer = setTimeout(() => {
                const tick = () => {
                  const next = dq!.queue.shift();
                  if (next) {
                    this.sendFromNode(node, next);
                    dq!.timer = setTimeout(tick, intervalMs);
                  } else {
                    dq!.timer = null;
                  }
                };
                tick();
              }, intervalMs);
            } else if (!node.drop) {
              dq.queue.push(msg);
            }
            this.setNodeStatus(node.id, {
              fill: dq.queue.length > 0 ? 'blue' : 'grey',
              shape: 'dot',
              text: dq.queue.length > 0 ? `queued: ${dq.queue.length}` : 'ready',
            });
          } else {
            const delayMs =
              node.pauseType === 'random'
                ? (Number(node.randomFirst || 1) +
                    Math.random() * (Number(node.randomLast || 5) - Number(node.randomFirst || 1))) *
                  unitMul
                : Math.max(0, Number(node.timeout || 1) * unitMul);
            const t = setTimeout(() => {
              this.timers.delete(t);
              if (this.running) this.sendFromNode(node, msg);
            }, delayMs);
            this.timers.add(t);
          }
          break;
        }

        case 'trigger': {
          const resetVal = String(node.reset || '');
          if (resetVal && ensureString(msg.payload) === resetVal) {
            const prev = this.triggerState.get(node.id);
            if (prev) {
              clearTimeout(prev.timer);
              this.triggerState.delete(node.id);
            }
            return;
          }
          const unitMul = node.units === 'min' ? 60000 : node.units === 'ms' ? 1 : 1000;
          const dur = Math.max(50, Number(node.duration || 2) * unitMul);
          const existing = this.triggerState.get(node.id);
          if (!existing) {
            const m1 = cloneMessage(msg);
            m1.payload = this.evaluateTypedValue(node.op1, String(node.op1type || 'str'), node, msg);
            this.sendFromNode(node, m1);
          } else if (!node.extend) {
            return;
          } else {
            clearTimeout(existing.timer);
          }
          const timer = setTimeout(() => {
            this.triggerState.delete(node.id);
            if (this.running) {
              const m2 = cloneMessage(msg);
              m2.payload = this.evaluateTypedValue(node.op2, String(node.op2type || 'str'), node, msg);
              this.sendFromNode(node, m2);
            }
          }, dur);
          this.triggerState.set(node.id, { timer, lastMsg: msg });
          break;
        }

        case 'rbe': {
          const prop = String(node.property || 'payload');
          const key = node.septopics !== false ? String(msg.topic || '__default__') : '__all__';
          const val = getObjectProperty(msg, prop);
          let map = this.rbeState.get(node.id);
          if (!map) {
            map = new Map();
            this.rbeState.set(node.id, map);
          }
          const hasPrev = map.has(key);
          const prev = map.get(key);
          if (node.func === 'deadband') {
            const num = Number(val);
            const prevNum = Number(prev);
            const gap = Number(node.gap || 0);
            if (!hasPrev || Math.abs(num - prevNum) >= gap) {
              map.set(key, num);
              this.sendFromNode(node, msg);
            }
          } else {
            if (!hasPrev) {
              map.set(key, cloneMessage(val));
              if (node.func !== 'rbei') this.sendFromNode(node, msg);
            } else if (!compareObjects(prev, val)) {
              map.set(key, cloneMessage(val));
              this.sendFromNode(node, msg);
            }
          }
          break;
        }

        case 'http response': {
          const ref = (msg._msgid_ref || (msg.res as Record<string, unknown> | undefined)?._corrId) as
            | string
            | undefined;
          if (!ref) return;
          const pending = this.pendingHttp.get(ref);
          if (!pending) return;
          clearTimeout(pending.timer);
          this.pendingHttp.delete(ref);
          if (!pending.res.headersSent) {
            const status = Number(node.statusCode || msg.statusCode || 200);
            const headers: Record<string, string> = {
              ...this.parseHeadersObject(node.headers),
              ...this.parseHeadersObject(msg.headers),
            };
            const contentType = String(node.contentType || '').trim();
            if (contentType) {
              headers['Content-Type'] = contentType;
            }
            for (const [k, v] of Object.entries(headers)) {
              if (v !== undefined) pending.res.setHeader(k, String(v));
            }
            if (Buffer.isBuffer(msg.payload)) {
              pending.res.status(status).send(msg.payload);
            } else if (typeof msg.payload === 'object' && msg.payload !== null) {
              pending.res.status(status).json(msg.payload);
            } else {
              pending.res.status(status).send(ensureString(msg.payload));
            }
          }
          break;
        }

        case 'http request': {
          const rawUrl = String(node.url || msg.url || '').trim();
          const parsedUrl = validateExternalUrl(rawUrl);
          const method = (node.method === 'use' ? String(msg.method || 'GET') : String(node.method || 'GET')).toUpperCase();
          const headers: Record<string, string> = {
            ...this.parseHeadersObject(node.headers),
            ...this.parseHeadersObject(msg.headers),
          };
          const bearerToken = String(node.bearerToken || msg.bearerToken || '').trim();
          if (bearerToken && !headers['Authorization'] && !headers['authorization']) {
            headers['Authorization'] = `Bearer ${bearerToken}`;
          }
          const rawTimeout = msg.timeout !== undefined && msg.timeout !== '' ? msg.timeout : node.timeout;
          const timeoutMs = Math.max(500, Math.min(60000, Number(rawTimeout || 12000) || 12000));
          const retMode = String(msg.ret || node.ret || 'txt');
          const init: RequestInit = { method, headers, signal: AbortSignal.timeout(timeoutMs) };
          if (method !== 'GET' && method !== 'HEAD' && msg.payload !== undefined) {
            if (Buffer.isBuffer(msg.payload)) {
              init.body = new Uint8Array(msg.payload);
            } else if (typeof msg.payload === 'object') {
              init.body = JSON.stringify(msg.payload);
              if (!headers['Content-Type'] && !headers['content-type']) {
                headers['Content-Type'] = 'application/json';
              }
            } else {
              init.body = String(msg.payload);
            }
          }
          this.setNodeStatus(node.id, { fill: 'blue', shape: 'dot', text: 'requesting' });
          const res = await fetch(parsedUrl.toString(), init);
          msg.statusCode = res.status;
          msg.headers = Object.fromEntries(res.headers.entries());
          if (retMode === 'bin') {
            msg.payload = Buffer.from(await res.arrayBuffer());
          } else {
            const text = await res.text();
            if (retMode === 'obj') {
              try {
                msg.payload = JSON.parse(text);
              } catch {
                msg.payload = text;
              }
            } else {
              msg.payload = text;
            }
          }
          this.setNodeStatus(node.id, {
            fill: res.ok ? 'green' : 'yellow',
            shape: 'dot',
            text: `${res.status}`,
          });
          this.sendFromNode(node, msg);
          break;
        }

        case 'mqtt out': {
          const msgBrokerRaw = typeof msg.broker === 'string' && msg.broker.trim() ? msg.broker.trim() : '';
          const brokerRaw = this.getNormalizedBroker(node) || (msgBrokerRaw && msgBrokerRaw !== 'local-broker' ? msgBrokerRaw : '');
          if (!brokerRaw) {
            this.setNodeStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set broker URL' });
            this.pushDebug(node, 'MQTT out requires a user-defined broker URL', 'warn', 'error', msg);
            return;
          }
          const topic = String(node.topic || msg.topic || '').trim();
          if (!topic) {
            this.setNodeStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set topic' });
            return;
          }
          const { client } = this.getOrCreateMqttClient(node, brokerRaw);
          const payload = msg.payload;
          const outBuf: string | Buffer = Buffer.isBuffer(payload)
            ? payload
            : typeof payload === 'object' && payload !== null
            ? JSON.stringify(payload)
            : ensureString(payload);
          const qos = this.parseQos(msg.qos ?? node.qos);
          const retain = msg.retain !== undefined ? Boolean(msg.retain) : Boolean(node.retain);
          this.mqttActiveTopics.add(topic);
          client.publish(topic, outBuf, { qos, retain }, (err) => {
            if (err) {
              this.emitError(node, err, msg);
            } else {
              this.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: `pub: ${topic.slice(0, 22)}` });
            }
          });
          break;
        }

        case 'websocket out': {
          const msgMode = typeof msg.mode === 'string' && (msg.mode === 'server' || msg.mode === 'client') ? msg.mode : '';
          const mode = msgMode || this.getWsMode(node);
          const wholemsg = msg.wholemsg !== undefined ? Boolean(msg.wholemsg) : Boolean(node.wholemsg);
          let outbound: unknown = msg.payload;
          if (wholemsg) {
            const copy: Record<string, unknown> = { ...msg };
            delete copy.req;
            delete copy.res;
            delete copy._msgid_ref;
            outbound = this.safeSerialize(copy);
          }
          const serialized = typeof outbound === 'string' ? outbound : JSON.stringify(outbound);

          if (mode === 'server') {
            const normPath = this.normalizeWsServerPath(node.path || msg.path);
            if (!normPath) {
              this.setNodeStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set server path' });
              return;
            }
            this.wsFlowBroadcast(normPath, serialized);
            this.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: `sent: ${normPath}` });
          } else {
            const rawUrl = String(node.url || msg.url || '').trim();
            if (!rawUrl) {
              this.setNodeStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set ws:// URL' });
              this.pushDebug(node, 'WebSocket out requires a user-defined ws:// or wss:// URL', 'warn', 'error', msg);
              return;
            }
            const ws = this.getOrCreateWsClient(node, rawUrl);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(serialized);
              this.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: 'sent' });
            } else if (ws.readyState === WebSocket.CONNECTING) {
              ws.once('open', () => {
                if (this.running && ws.readyState === WebSocket.OPEN) {
                  ws.send(serialized);
                  this.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: 'sent' });
                }
              });
            } else {
              this.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: 'not connected' });
            }
          }
          break;
        }

        case 'split': {
          const payload = msg.payload;
          const partsId = generateId();
          if (Array.isArray(payload)) {
            const chunk = Math.max(1, Number(node.arraySplt || 1));
            const total = Math.ceil(payload.length / chunk);
            for (let i = 0; i < total; i++) {
              const m = cloneMessage(msg);
              const slice = payload.slice(i * chunk, (i + 1) * chunk);
              m.payload = chunk === 1 ? slice[0] : slice;
              m.parts = { id: partsId, type: 'array', index: i, count: total, len: chunk };
              this.sendFromNode(node, m);
            }
          } else if (typeof payload === 'string') {
            const rawSep = String(node.splt ?? '\\n').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
            const items = payload.split(rawSep);
            items.forEach((item, i) => {
              const m = cloneMessage(msg);
              m.payload = item;
              m.parts = { id: partsId, type: 'string', index: i, count: items.length, ch: rawSep };
              this.sendFromNode(node, m);
            });
          } else if (payload && typeof payload === 'object') {
            const entries = Object.entries(payload as Record<string, unknown>);
            entries.forEach(([k, v], i) => {
              const m = cloneMessage(msg);
              m.payload = v;
              if (node.addname) setObjectProperty(m, String(node.addname), k);
              m.parts = { id: partsId, type: 'object', index: i, count: entries.length, key: k };
              this.sendFromNode(node, m);
            });
          }
          break;
        }

        case 'join': {
          const mode = String(node.mode || 'auto');
          const parts = msg.parts as
            | { id: string; type: string; index: number; count?: number; key?: string; ch?: string }
            | undefined;
          const groupKey = mode === 'auto' && parts?.id ? parts.id : '__manual__';
          let groups = this.joinBuffers.get(node.id);
          if (!groups) {
            groups = new Map();
            this.joinBuffers.set(node.id, groups);
          }
          let entry = groups.get(groupKey);
          if (!entry) {
            entry = { msgs: [] };
            groups.set(groupKey, entry);
          }
          entry.msgs.push(msg);

          const flush = () => {
            if (entry!.timer) clearTimeout(entry!.timer);
            const list = entry!.msgs;
            groups!.delete(groupKey);
            if (list.length === 0) return;
            const outMsg = cloneMessage(list[list.length - 1]);
            delete outMsg.parts;
            const build =
              mode === 'auto' && parts?.type
                ? parts.type
                : String(node.build || 'array');
            const prop = String(node.property || 'payload');
            if (build === 'array') {
              setObjectProperty(outMsg, prop, list.map((m) => getObjectProperty(m, prop)));
            } else if (build === 'string') {
              const sep = mode === 'auto' && parts?.ch !== undefined ? parts.ch : String(node.joiner ?? ',');
              setObjectProperty(outMsg, prop, list.map((m) => ensureString(getObjectProperty(m, prop))).join(sep));
            } else if (build === 'object') {
              const obj: Record<string, unknown> = {};
              const keyProp = String(node.key || 'topic');
              list.forEach((m) => {
                const mp = m.parts as { key?: string } | undefined;
                const k = mp?.key ?? ensureString(getObjectProperty(m, keyProp));
                obj[k] = getObjectProperty(m, prop);
              });
              setObjectProperty(outMsg, prop, obj);
            } else if (build === 'merged') {
              const merged: Record<string, unknown> = {};
              list.forEach((m) => {
                const p = getObjectProperty(m, prop);
                if (p && typeof p === 'object') Object.assign(merged, p);
              });
              setObjectProperty(outMsg, prop, merged);
            }
            this.sendFromNode(node, outMsg);
          };

          if (mode === 'auto' && parts?.count && entry.msgs.length >= parts.count) {
            flush();
          } else if (mode === 'custom') {
            const count = Number(node.count);
            if (count > 0 && entry.msgs.length >= count) {
              flush();
            } else if (Number(node.timeout) > 0) {
              if (entry.timer) clearTimeout(entry.timer);
              entry.timer = setTimeout(flush, Number(node.timeout) * 1000);
            }
          }
          break;
        }

        case 'sort': {
          const prop = String(node.target || 'payload');
          const arr = getObjectProperty(msg, prop);
          if (!Array.isArray(arr)) return;
          const desc = node.order === 'descending';
          const asNum = Boolean(node.as_num);
          const sorted = [...arr].sort((a, b) => {
            if (asNum) return desc ? Number(b) - Number(a) : Number(a) - Number(b);
            const sa = ensureString(a);
            const sb = ensureString(b);
            return desc ? sb.localeCompare(sa) : sa.localeCompare(sb);
          });
          setObjectProperty(msg, prop, sorted);
          this.sendFromNode(node, msg);
          break;
        }

        case 'batch': {
          const count = Math.max(1, Number(node.count || 3));
          let buf = this.batchBuffers.get(node.id);
          if (!buf) {
            buf = [];
            this.batchBuffers.set(node.id, buf);
          }
          buf.push(msg);
          if (buf.length >= count) {
            const batchId = generateId();
            const out = buf.splice(0, count);
            out.forEach((m, i) => {
              m.parts = { id: batchId, type: 'array', index: i, count: out.length };
              this.sendFromNode(node, m);
            });
          }
          break;
        }

        case 'json': {
          const prop = String(node.property || 'payload');
          const val = getObjectProperty(msg, prop);
          const action = String(node.action || '');
          if (action === 'str' || (action === '' && typeof val === 'object' && val !== null)) {
            setObjectProperty(msg, prop, JSON.stringify(val, null, node.pretty ? 2 : undefined));
          } else if (action === 'obj' || (action === '' && typeof val === 'string')) {
            setObjectProperty(msg, prop, JSON.parse(String(val)));
          }
          this.sendFromNode(node, msg);
          break;
        }

        case 'csv': {
          const sep = String(node.sep || ',');
          if (typeof msg.payload === 'string') {
            msg.payload = parseCsvString(msg.payload, sep, node.hdrin !== false, String(node.temp || ''));
          } else if (Array.isArray(msg.payload)) {
            msg.payload = toCsvString(msg.payload, sep, node.hdrout === 'all');
          }
          this.sendFromNode(node, msg);
          break;
        }

        case 'yaml': {
          const prop = String(node.property || 'payload');
          const val = getObjectProperty(msg, prop);
          if (typeof val === 'string') setObjectProperty(msg, prop, yaml.load(val));
          else setObjectProperty(msg, prop, yaml.dump(val));
          this.sendFromNode(node, msg);
          break;
        }

        case 'xml': {
          const prop = String(node.property || 'payload');
          const val = getObjectProperty(msg, prop);
          if (typeof val === 'string') setObjectProperty(msg, prop, simpleXmlToObject(val));
          else setObjectProperty(msg, prop, objectToSimpleXml(val));
          this.sendFromNode(node, msg);
          break;
        }

        case 'file': {
          const filename = this.resolveDynamicFilePath(node, msg);
          const resolved = resolveNodeFilePath(filename);
          const action = String(node.overwriteFile || 'false');
          if (action === 'delete') {
            if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
          } else {
            fs.mkdirSync(path.dirname(resolved), { recursive: true });
            const content = ensureString(msg.payload) + (node.appendNewline ? '\n' : '');
            if (action === 'true') fs.writeFileSync(resolved, content, 'utf8');
            else fs.appendFileSync(resolved, content, 'utf8');
          }
          msg.filename = resolved;
          this.broadcast({ type: 'runtime:state', data: this.getSnapshot() });
          this.sendFromNode(node, msg);
          break;
        }

        case 'file in': {
          const filename = this.resolveDynamicFilePath(node, msg);
          const resolved = resolveNodeFilePath(filename);
          const text = fs.readFileSync(resolved, 'utf8');
          msg.filename = resolved;
          if (node.format === 'lines') {
            const lines = text.split(/\r?\n/);
            const pid = generateId();
            lines.forEach((line, i) => {
              const m = cloneMessage(msg);
              m.payload = line;
              m.parts = { id: pid, type: 'string', index: i, count: lines.length };
              this.sendFromNode(node, m);
            });
          } else if (node.format === 'json') {
            msg.payload = JSON.parse(text);
            this.sendFromNode(node, msg);
          } else {
            msg.payload = text;
            this.sendFromNode(node, msg);
          }
          break;
        }

        case 'ui_gauge':
        case 'ui_text':
        case 'ui_chart':
        case 'ui_switch': {
          const widget = this.dashboardWidgets.get(node.id);
          if (widget) {
            widget.value = msg.payload;
            widget.updatedAt = new Date().toISOString();
            if (widget.type === 'ui_chart') {
              const num = Number(msg.payload);
              if (!Number.isNaN(num)) {
                widget.history = [...(widget.history || []), { t: Date.now(), v: num }].slice(-40);
              }
            }
            this.broadcast({ type: 'dashboard:update', data: widget });
          }
          if (node.type === 'ui_switch') {
            this.sendFromNode(node, msg);
          }
          break;
        }

        case 'ui_template': {
          const widget = this.dashboardWidgets.get(node.id);
          if (!widget) break;
          const tplLang = String(node.language || 'html').toLowerCase() === 'csharp' ? 'csharp' : 'html';
          const rawTpl = String(node.template || '');
          widget.templateLanguage = tplLang;
          widget.value = msg.payload;
          widget.updatedAt = new Date().toISOString();
          widget.error = undefined;
          if (tplLang === 'csharp') {
            this.setNodeStatus(node.id, { fill: 'blue', shape: 'dot', text: 'rendering C#...' });
            try {
              widget.html = await this.renderCSharpTemplate(node, msg, rawTpl);
              this.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: 'rendered' });
            } catch (err) {
              const errMsg = err instanceof Error ? err.message : String(err);
              widget.error = errMsg;
              this.broadcast({ type: 'dashboard:update', data: widget });
              this.emitError(node, err instanceof Error ? err : new Error(errMsg), msg);
              break;
            }
          } else {
            widget.html = renderMustache(rawTpl, msg);
            this.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: 'updated' });
          }
          this.broadcast({ type: 'dashboard:update', data: widget });
          break;
        }

        case 'ui_media': {
          const widget = this.dashboardWidgets.get(node.id);
          if (!widget) break;
          const payload = msg.payload;
          let nextUrl = String(node.source || '').trim();
          let nextType = String(node.mediaType || 'auto');
          let nextCaption = node.caption ? String(node.caption) : undefined;

          if (Buffer.isBuffer(payload)) {
            let mime = typeof msg.mimeType === 'string' && msg.mimeType.trim() ? msg.mimeType.trim() : '';
            if (!mime) {
              if (payload.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) mime = 'image/png';
              else if (payload.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) mime = 'image/jpeg';
              else if (payload.subarray(0, 4).toString('ascii') === 'GIF8') mime = 'image/gif';
              else if (payload.subarray(0, 4).toString('ascii') === 'RIFF' && payload.subarray(8, 12).toString('ascii') === 'WEBP') mime = 'image/webp';
              else if (payload.subarray(0, 4).toString('ascii') === '%PDF') mime = 'application/pdf';
              else if (payload.subarray(4, 8).toString('ascii') === 'ftyp') mime = 'video/mp4';
              else if (payload.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) mime = 'video/webm';
              else if (payload.subarray(0, 3).toString('ascii') === 'ID3') mime = 'audio/mpeg';
              else mime = 'image/png';
            }
            nextUrl = `data:${mime};base64,${payload.toString('base64')}`;
          } else if (typeof payload === 'string' && payload.trim()) {
            nextUrl = payload.trim();
          } else if (payload && typeof payload === 'object') {
            const obj = payload as Record<string, unknown>;
            if (typeof obj.url === 'string' && obj.url.trim()) nextUrl = obj.url.trim();
            else if (typeof obj.src === 'string' && obj.src.trim()) nextUrl = obj.src.trim();
            else if (typeof obj.mediaUrl === 'string' && obj.mediaUrl.trim()) nextUrl = obj.mediaUrl.trim();
            if (typeof obj.mediaType === 'string' && obj.mediaType.trim()) nextType = obj.mediaType.trim();
            if (typeof obj.caption === 'string') nextCaption = obj.caption;
          }

          const isSafeUrl =
            nextUrl.startsWith('http://') ||
            nextUrl.startsWith('https://') ||
            nextUrl.startsWith('/') ||
            /^data:(image\/(png|jpeg|jpg|gif|webp|bmp|svg\+xml|x-icon|avif)|video\/(mp4|webm|ogg|quicktime)|audio\/(mpeg|wav|ogg|mp4)|application\/pdf);base64,/i.test(nextUrl);

          if (!nextUrl) {
            widget.error = 'No media URL or file provided';
            this.setNodeStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'empty source' });
          } else if (!isSafeUrl) {
            widget.error = 'Blocked unsafe media URL scheme';
            this.setNodeStatus(node.id, { fill: 'red', shape: 'dot', text: 'invalid URL' });
            this.broadcast({ type: 'dashboard:update', data: widget });
            this.emitError(node, new Error('Blocked unsafe media URL scheme'), msg);
            break;
          } else {
            widget.error = undefined;
            widget.mediaUrl = nextUrl;
            const allowedMediaTypes = new Set(['auto', 'image', 'gif', 'video', 'audio', 'svg', 'pdf']);
            widget.mediaType = (allowedMediaTypes.has(nextType) ? nextType : 'auto') as DashboardWidgetState['mediaType'];
            widget.caption = nextCaption;
            widget.value = nextUrl.startsWith('data:') ? `[data URI ${Math.round(nextUrl.length / 1024)}KB]` : nextUrl;
            widget.updatedAt = new Date().toISOString();
            this.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: 'updated' });
          }
          this.broadcast({ type: 'dashboard:update', data: widget });
          break;
        }

        case 'ui_table': {
          const widget = this.dashboardWidgets.get(node.id);
          if (!widget) break;
          if (Array.isArray(msg.payload)) {
            widget.value = msg.payload;
          } else if (msg.payload && typeof msg.payload === 'object') {
            widget.value = [msg.payload];
          } else if (msg.payload === null || msg.payload === undefined) {
            widget.value = [];
          }
          if (Array.isArray(msg.columns)) {
            widget.columns = msg.columns.map((c) => String(c));
          }
          widget.updatedAt = new Date().toISOString();
          this.broadcast({ type: 'dashboard:update', data: widget });
          break;
        }

        case 'ui_form': {
          const widget = this.dashboardWidgets.get(node.id);
          if (!widget) break;
          if (msg.payload && typeof msg.payload === 'object') {
            widget.value = msg.payload;
            widget.updatedAt = new Date().toISOString();
            this.broadcast({ type: 'dashboard:update', data: widget });
          }
          break;
        }

        case 'ui_dropdown':
        case 'ui_button_group': {
          const widget = this.dashboardWidgets.get(node.id);
          if (!widget) break;
          if (Array.isArray(msg.options)) {
            widget.options = parseDashboardOptions(msg.options);
          }
          if (msg.payload !== undefined) {
            widget.value = msg.payload;
          }
          widget.updatedAt = new Date().toISOString();
          this.broadcast({ type: 'dashboard:update', data: widget });
          break;
        }

        case 'ui_numeric':
        case 'ui_slider':
        case 'ui_text_input':
        case 'ui_date_picker':
        case 'ui_colour_picker': {
          const widget = this.dashboardWidgets.get(node.id);
          if (!widget) break;
          widget.value = msg.payload;
          widget.updatedAt = new Date().toISOString();
          this.broadcast({ type: 'dashboard:update', data: widget });
          break;
        }

        case 'ui_toast': {
          const widget = this.dashboardWidgets.get(node.id);
          if (!widget) break;
          const rawSev = String(msg.severity ?? msg.level ?? node.severity ?? 'info').toLowerCase();
          widget.severity =
            rawSev === 'success' || rawSev === 'warning' || rawSev === 'error'
              ? rawSev
              : rawSev === 'warn'
              ? 'warning'
              : 'info';
          widget.value = msg.payload;
          widget.caption = typeof msg.topic === 'string' && msg.topic.trim() ? msg.topic.trim() : undefined;
          widget.updatedAt = new Date().toISOString();
          this.broadcast({ type: 'dashboard:update', data: widget });
          break;
        }

        case 'ui_kpi': {
          const widget = this.dashboardWidgets.get(node.id);
          if (!widget) break;
          if (msg.payload && typeof msg.payload === 'object' && !Array.isArray(msg.payload)) {
            const o = msg.payload as Record<string, unknown>;
            if (o.value !== undefined) widget.value = o.value;
            if (o.trend !== undefined) widget.trend = String(o.trend);
            if (o.trendDir === 'up' || o.trendDir === 'down' || o.trendDir === 'flat') {
              widget.trendDir = o.trendDir;
            }
            if (o.unit !== undefined) widget.unit = String(o.unit);
            if (o.subtitle !== undefined) widget.subtitle = String(o.subtitle);
            if (o.color !== undefined) widget.color = String(o.color);
          } else {
            widget.value = msg.payload;
          }
          if (msg.trend !== undefined) widget.trend = String(msg.trend);
          if (msg.trendDir === 'up' || msg.trendDir === 'down' || msg.trendDir === 'flat') {
            widget.trendDir = msg.trendDir;
          }
          widget.updatedAt = new Date().toISOString();
          this.broadcast({ type: 'dashboard:update', data: widget });
          break;
        }

        case 'ui_ring': {
          const widget = this.dashboardWidgets.get(node.id);
          if (!widget) break;
          if (msg.payload && typeof msg.payload === 'object' && !Array.isArray(msg.payload)) {
            const o = msg.payload as Record<string, unknown>;
            if (o.value !== undefined) widget.value = Number(o.value);
            if (o.statusLabel !== undefined) widget.statusLabel = String(o.statusLabel);
            if (o.subtitle !== undefined) widget.subtitle = String(o.subtitle);
            if (o.buttonLabel !== undefined) widget.buttonLabel = String(o.buttonLabel);
            if (o.color !== undefined) widget.color = String(o.color);
          } else {
            const num = Number(msg.payload);
            if (!Number.isNaN(num)) widget.value = num;
          }
          widget.updatedAt = new Date().toISOString();
          this.broadcast({ type: 'dashboard:update', data: widget });
          break;
        }

        case 'ui_donut':
        case 'ui_ranked_bars':
        case 'ui_alerts':
        case 'ui_timeline':
        case 'ui_map': {
          const widget = this.dashboardWidgets.get(node.id);
          if (!widget) break;
          if (Array.isArray(msg.payload)) {
            widget.value = msg.payload;
          } else if (msg.payload && typeof msg.payload === 'object') {
            widget.value = [msg.payload];
          }
          if (typeof msg.subtitle === 'string') widget.subtitle = msg.subtitle;
          if (typeof msg.buttonLabel === 'string') widget.buttonLabel = msg.buttonLabel;
          widget.updatedAt = new Date().toISOString();
          this.broadcast({ type: 'dashboard:update', data: widget });
          break;
        }

        default:
          this.sendFromNode(node, msg);
      }

      // Trigger complete nodes on the same tab
      if (node.type !== 'complete' && node.z) {
        for (const c of this.activeNodes.values()) {
          if (c.type === 'complete' && c.z === node.z) {
            const scope = Array.isArray(c.scope) ? (c.scope as string[]) : [];
            if (scope.length === 0 || scope.includes(node.id)) {
              this.sendFromNode(c, cloneMessage(msg));
            }
          }
        }
      }
    } catch (err) {
      this.emitError(node, err, msg);
    }
  }

  private evalSwitchRule(op: string, a: unknown, b: unknown, c?: unknown): boolean {
    switch (op) {
      case 'eq': return a == b; // eslint-disable-line eqeqeq
      case 'neq': return a != b; // eslint-disable-line eqeqeq
      case 'lt': return Number(a) < Number(b);
      case 'lte': return Number(a) <= Number(b);
      case 'gt': return Number(a) > Number(b);
      case 'gte': return Number(a) >= Number(b);
      case 'btwn': {
        const na = Number(a);
        const nb = Number(b);
        const nc = Number(c);
        return na >= Math.min(nb, nc) && na <= Math.max(nb, nc);
      }
      case 'cont': return ensureString(a).includes(ensureString(b));
      case 'regex': return new RegExp(ensureString(b)).test(ensureString(a));
      case 'true': return a === true;
      case 'false': return a === false;
      case 'null': return a === null || a === undefined;
      case 'nnull': return a !== null && a !== undefined;
      case 'empty': return a === '' || (Array.isArray(a) && a.length === 0) || (typeof a === 'object' && a !== null && Object.keys(a).length === 0);
      case 'nempty': return !(a === '' || (Array.isArray(a) && a.length === 0) || (typeof a === 'object' && a !== null && Object.keys(a).length === 0));
      case 'istype': return b === 'array' ? Array.isArray(a) : typeof a === b;
      default: return false;
    }
  }

  private runFunctionCode(
    node: FlowNode,
    code: string,
    msg: Record<string, unknown>,
    phase: 'init' | 'msg' | 'finalize',
  ): void {
    const ctx = this.makeContextApi(node.id, node.z || '');
    const sandbox = {
      msg,
      node: {
        id: node.id,
        name: node.name || '',
        send: (out: unknown) => this.sendFromNode(node, out),
        done: (err?: Error) => {
          if (err) this.emitError(node, err, msg);
        },
        status: (st: NodeStatus) => this.setNodeStatus(node.id, st),
        log: (m: unknown) => this.pushDebug(node, m, 'log', 'node.log', msg),
        warn: (m: unknown) => this.pushDebug(node, m, 'warn', 'node.warn', msg),
        error: (err: unknown, m?: Record<string, unknown>) => this.emitError(node, err, m || msg),
        on: (ev: string, cb: () => void) => {
          if (ev === 'close') this.funcFinalizers.push(cb);
        },
      },
      context: ctx,
      flow: ctx.flow,
      global: ctx.global,
      env: { get: (k: string) => process.env[k] },
      RED: {
        util: { cloneMessage, getObjectProperty, setObjectProperty, deleteObjectProperty, generateId, ensureString },
      },
      console: {
        log: (...args: unknown[]) => this.pushDebug(node, args.length === 1 ? args[0] : args, 'log', 'console', msg),
        warn: (...args: unknown[]) => this.pushDebug(node, args.length === 1 ? args[0] : args, 'warn', 'console', msg),
        error: (...args: unknown[]) => this.pushDebug(node, args.length === 1 ? args[0] : args, 'error', 'console', msg),
      },
      Buffer,
      Math,
      Date,
      JSON,
      parseInt,
      parseFloat,
      Number,
      String,
      Boolean,
      Array,
      Object,
      RegExp,
      setTimeout: (fn: () => void, ms: number) => {
        const t = setTimeout(() => {
          this.timers.delete(t);
          if (this.running) fn();
        }, ms);
        this.timers.add(t);
        return t;
      },
      clearTimeout: (t: NodeJS.Timeout) => {
        clearTimeout(t);
        this.timers.delete(t);
      },
    };

    const vmContext = vm.createContext(sandbox);
    const wrapped = `(function(){\n${code}\n})()`;
    const timeoutMs = Math.max(500, Math.min(15000, Number(node.timeout || 5) * 1000));
    const script = new vm.Script(wrapped, { filename: `function-${node.id}.js` });
    const result = script.runInContext(vmContext, { timeout: timeoutMs });
    if (phase === 'msg' && result !== undefined && result !== null) {
      this.sendFromNode(node, result);
    }
  }

  private runPowerShellNode(node: FlowNode, msg: Record<string, unknown>): void {
    const userScript = String(node.script || '').trim();
    if (!userScript) {
      this.setNodeStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'empty script' });
      return;
    }

    const shellPref = String(node.shell || 'auto');
    const candidates =
      shellPref === 'pwsh'
        ? process.platform === 'win32'
          ? ['pwsh.exe', 'pwsh']
          : ['pwsh']
        : shellPref === 'powershell'
        ? ['powershell.exe']
        : process.platform === 'win32'
        ? ['pwsh.exe', 'powershell.exe']
        : ['pwsh'];

    let cwd = DATA_DIR;
    const rawCwd = String(node.cwd || '').trim();
    if (rawCwd) {
      const resolvedCwd = path.resolve(rawCwd);
      try {
        if (!fs.statSync(resolvedCwd).isDirectory()) {
          this.emitError(node, new Error(`Working directory is not a folder: ${rawCwd}`), msg);
          return;
        }
        cwd = resolvedCwd;
      } catch {
        this.emitError(node, new Error(`Working directory not found: ${rawCwd}`), msg);
        return;
      }
    } else {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    const timeoutMs = Math.max(1000, Math.min(120000, (Number(node.timeout) || 15) * 1000));
    const outputMode = String(node.outputMode || 'auto');
    const MAX_BYTES = 2 * 1024 * 1024;

    const preamble = [
      "$ProgressPreference = 'SilentlyContinue'",
      '[Console]::InputEncoding = [System.Text.Encoding]::UTF8',
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      '$__fcRaw = [Console]::In.ReadToEnd()',
      '$msg = $null',
      '$payload = $null',
      '$topic = $null',
      'if ($__fcRaw) {',
      '  try {',
      '    $msg = $__fcRaw | ConvertFrom-Json',
      '    $payload = $msg.payload',
      '    $topic = $msg.topic',
      '  } catch {',
      '    $payload = $__fcRaw',
      '  }',
      '}',
    ].join('\n');

    const fullScript = `${preamble}\n${userScript}`;
    const encoded = Buffer.from(fullScript, 'utf16le').toString('base64');

    const msgCopy: Record<string, unknown> = { ...msg };
    delete msgCopy.req;
    delete msgCopy.res;
    delete msgCopy._msgid_ref;
    const stdinPayload = JSON.stringify(this.safeSerialize(msgCopy));

    const trySpawn = (index: number) => {
      if (!this.running) return;
      const exe = candidates[index];
      this.setNodeStatus(node.id, { fill: 'blue', shape: 'dot', text: `running (${exe})` });

      let settled = false;
      let timedOut = false;
      let stdoutTrunc = false;
      let stderrTrunc = false;
      const stdoutChunks: Buffer[] = [];
      const stderrChunks: Buffer[] = [];
      let stdoutBytes = 0;
      let stderrBytes = 0;

      const child = spawn(exe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
        cwd,
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      this.activeProcesses.add(child);

      const timer = setTimeout(() => {
        if (settled) return;
        timedOut = true;
        try {
          child.kill();
        } catch {
          // ignore kill error
        }
      }, timeoutMs);

      const cleanup = () => {
        clearTimeout(timer);
        this.activeProcesses.delete(child);
      };

      child.stdout?.on('data', (chunk: Buffer) => {
        if (stdoutBytes >= MAX_BYTES) {
          stdoutTrunc = true;
          return;
        }
        const remaining = MAX_BYTES - stdoutBytes;
        stdoutChunks.push(chunk.length > remaining ? chunk.subarray(0, remaining) : chunk);
        stdoutBytes += Math.min(chunk.length, remaining);
        if (chunk.length > remaining) stdoutTrunc = true;
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        if (stderrBytes >= MAX_BYTES) {
          stderrTrunc = true;
          return;
        }
        const remaining = MAX_BYTES - stderrBytes;
        stderrChunks.push(chunk.length > remaining ? chunk.subarray(0, remaining) : chunk);
        stderrBytes += Math.min(chunk.length, remaining);
        if (chunk.length > remaining) stderrTrunc = true;
      });

      child.stdin?.on('error', () => {
        // ignore EPIPE if process exits before reading stdin
      });
      child.stdin?.end(stdinPayload, 'utf8');

      child.on('error', (err: NodeJS.ErrnoException) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (err.code === 'ENOENT' && index + 1 < candidates.length) {
          trySpawn(index + 1);
          return;
        }
        if (err.code === 'ENOENT') {
          this.emitError(
            node,
            new Error(
              `PowerShell executable (${candidates.join(' / ')}) not found on this host. Run NodeSyntaX locally with PowerShell installed.`,
            ),
            msg,
          );
          this.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: 'PowerShell not found' });
          return;
        }
        this.emitError(node, err, msg);
      });

      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (!this.running) return;

        if (timedOut) {
          this.emitError(node, new Error(`PowerShell timed out after ${timeoutMs / 1000}s`), msg);
          return;
        }

        const stdoutRaw = Buffer.concat(stdoutChunks).toString('utf8').replace(/\r\n/g, '\n').trim();
        const stderrRaw = Buffer.concat(stderrChunks).toString('utf8').replace(/\r\n/g, '\n').trim();
        const stdoutStr = stdoutTrunc ? `${stdoutRaw}\n[truncated at 2 MB]` : stdoutRaw;
        const stderrStr = stderrTrunc ? `${stderrRaw}\n[truncated at 2 MB]` : stderrRaw;

        let parsedPayload: unknown = stdoutStr;
        if (outputMode === 'json' || outputMode === 'auto') {
          if (stdoutStr) {
            try {
              parsedPayload = JSON.parse(stdoutStr);
            } catch {
              parsedPayload = stdoutStr;
            }
          }
        }

        const exitCode = typeof code === 'number' ? code : -1;
        const outMsg: Record<string, unknown> = {
          ...msg,
          payload: parsedPayload,
          stdout: stdoutStr,
          stderr: stderrStr,
          exitCode,
          rc: { code: exitCode },
        };

        this.setNodeStatus(node.id, {
          fill: exitCode === 0 ? 'green' : 'red',
          shape: 'dot',
          text: exitCode === 0 ? 'done (0)' : `exit ${exitCode}`,
        });
        this.sendFromNode(node, outMsg);
      });
    };

    trySpawn(0);
  }

  private runChildProcess(
    candidates: string[],
    args: string[],
    opts: {
      cwd: string;
      stdin?: string;
      env?: NodeJS.ProcessEnv;
      timeoutMs: number;
      maxBytes: number;
    },
  ): Promise<{
    ok: boolean;
    code: number;
    stdout: string;
    stderr: string;
    timedOut: boolean;
    notFound: boolean;
    exeUsed: string;
    error?: Error;
  }> {
    return new Promise((resolve) => {
      const attempt = (index: number) => {
        const exe = candidates[index];
        let settled = false;
        let timedOut = false;
        let stdoutTrunc = false;
        let stderrTrunc = false;
        const stdoutChunks: Buffer[] = [];
        const stderrChunks: Buffer[] = [];
        let stdoutBytes = 0;
        let stderrBytes = 0;

        const child = spawn(exe, args, {
          cwd: opts.cwd,
          env: opts.env,
          shell: false,
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        this.activeProcesses.add(child);

        const timer = setTimeout(() => {
          if (settled) return;
          timedOut = true;
          try {
            child.kill();
          } catch {
            // ignore kill error
          }
        }, Math.max(250, opts.timeoutMs));

        const cleanup = () => {
          clearTimeout(timer);
          this.activeProcesses.delete(child);
        };

        child.stdout?.on('data', (chunk: Buffer) => {
          if (stdoutBytes >= opts.maxBytes) {
            stdoutTrunc = true;
            return;
          }
          const rem = opts.maxBytes - stdoutBytes;
          stdoutChunks.push(chunk.length > rem ? chunk.subarray(0, rem) : chunk);
          stdoutBytes += Math.min(chunk.length, rem);
          if (chunk.length > rem) stdoutTrunc = true;
        });

        child.stderr?.on('data', (chunk: Buffer) => {
          if (stderrBytes >= opts.maxBytes) {
            stderrTrunc = true;
            return;
          }
          const rem = opts.maxBytes - stderrBytes;
          stderrChunks.push(chunk.length > rem ? chunk.subarray(0, rem) : chunk);
          stderrBytes += Math.min(chunk.length, rem);
          if (chunk.length > rem) stderrTrunc = true;
        });

        child.stdin?.on('error', () => {
          // ignore EPIPE if child exits before reading stdin
        });
        if (opts.stdin !== undefined) {
          child.stdin?.end(opts.stdin, 'utf8');
        } else {
          child.stdin?.end();
        }

        child.on('error', (err: NodeJS.ErrnoException) => {
          if (settled) return;
          settled = true;
          cleanup();
          if (err.code === 'ENOENT' && index + 1 < candidates.length) {
            attempt(index + 1);
            return;
          }
          resolve({
            ok: false,
            code: -1,
            stdout: '',
            stderr: err.message,
            timedOut: false,
            notFound: err.code === 'ENOENT',
            exeUsed: exe,
            error: err,
          });
        });

        child.on('close', (code) => {
          if (settled) return;
          settled = true;
          cleanup();
          const stdoutRaw = Buffer.concat(stdoutChunks).toString('utf8').replace(/\r\n/g, '\n').trim();
          const stderrRaw = Buffer.concat(stderrChunks).toString('utf8').replace(/\r\n/g, '\n').trim();
          const stdout = stdoutTrunc ? `${stdoutRaw}\n[truncated at 2 MB]` : stdoutRaw;
          const stderr = stderrTrunc ? `${stderrRaw}\n[truncated at 2 MB]` : stderrRaw;
          const exitCode = typeof code === 'number' ? code : -1;
          resolve({
            ok: !timedOut && exitCode === 0,
            code: exitCode,
            stdout,
            stderr,
            timedOut,
            notFound: false,
            exeUsed: exe,
          });
        });
      };

      attempt(0);
    });
  }

  private async runScriptNode(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const lang = String(node.language || 'python').toLowerCase();
    const userCode = String(node.code || '').trim();
    if (!userCode) {
      this.setNodeStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'empty script' });
      return;
    }

    let cwd = DATA_DIR;
    const rawCwd = String(node.cwd || '').trim();
    if (rawCwd) {
      const resolvedCwd = path.resolve(rawCwd);
      try {
        if (!fs.statSync(resolvedCwd).isDirectory()) {
          this.emitError(node, new Error(`Working directory is not a folder: ${rawCwd}`), msg);
          return;
        }
        cwd = resolvedCwd;
      } catch {
        this.emitError(node, new Error(`Working directory not found: ${rawCwd}`), msg);
        return;
      }
    } else {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    const timeoutMs = Math.max(1000, Math.min(120000, (Number(node.timeout) || 15) * 1000));
    const deadline = Date.now() + timeoutMs;
    const remaining = () => Math.max(250, deadline - Date.now());
    const outputMode = String(node.outputMode || 'auto');
    const MAX_BYTES = 2 * 1024 * 1024;
    const isWin = process.platform === 'win32';
    const binExt = isWin ? '.exe' : '';

    const msgCopy: Record<string, unknown> = { ...msg };
    delete msgCopy.req;
    delete msgCopy.res;
    delete msgCopy._msgid_ref;
    const stdinPayload = JSON.stringify(this.safeSerialize(msgCopy));

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-script-'));

    const finish = (
      result: { ok: boolean; code: number; stdout: string; stderr: string; timedOut: boolean; notFound: boolean; exeUsed: string; error?: Error },
      phase: 'compile' | 'run',
    ) => {
      if (!this.running) return;
      if (result.notFound) {
        this.emitError(
          node,
          new Error(`Runtime for "${lang}" (${result.exeUsed}) is not installed on this host.`),
          msg,
        );
        this.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: `${result.exeUsed} not found` });
        return;
      }
      if (result.timedOut) {
        this.emitError(node, new Error(`${lang} ${phase} timed out after ${timeoutMs / 1000}s`), msg);
        return;
      }
      if (result.error) {
        this.emitError(node, result.error, msg);
        return;
      }

      let parsedPayload: unknown = result.stdout;
      if (phase === 'run' && (outputMode === 'json' || outputMode === 'auto') && result.stdout) {
        try {
          parsedPayload = JSON.parse(result.stdout);
        } catch {
          parsedPayload = result.stdout;
        }
      }

      const outMsg: Record<string, unknown> = {
        ...msg,
        language: lang,
        payload: phase === 'compile' ? result.stderr || result.stdout : parsedPayload,
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.code,
        rc: { code: result.code },
      };

      this.setNodeStatus(node.id, {
        fill: result.code === 0 ? 'green' : 'red',
        shape: 'dot',
        text:
          phase === 'compile' && result.code !== 0
            ? `compile err (${result.code})`
            : result.code === 0
            ? `${lang} ok (0)`
            : `exit ${result.code}`,
      });
      this.sendFromNode(node, outMsg);
    };

    try {
      this.setNodeStatus(node.id, { fill: 'blue', shape: 'dot', text: `running ${lang}...` });

      switch (lang) {
        case 'python': {
          const file = path.join(tmpDir, 'main.py');
          const header = [
            'import sys as __fc_sys, json as __fc_json',
            '__fc_raw = __fc_sys.stdin.read()',
            'try:',
            '    msg = __fc_json.loads(__fc_raw) if __fc_raw else {}',
            'except Exception:',
            '    msg = {"payload": __fc_raw}',
            'payload = msg.get("payload") if isinstance(msg, dict) else msg',
            'topic = msg.get("topic") if isinstance(msg, dict) else None',
            '',
          ].join('\n');
          fs.writeFileSync(file, `${header}${userCode}\n`, 'utf8');
          const res = await this.runChildProcess(isWin ? ['python', 'python3', 'py'] : ['python3', 'python'], [file], {
            cwd,
            stdin: stdinPayload,
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          finish(res, 'run');
          break;
        }

        case 'powershell': {
          const preamble = [
            "$ProgressPreference = 'SilentlyContinue'",
            '[Console]::InputEncoding = [System.Text.Encoding]::UTF8',
            '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
            '$__fcRaw = [Console]::In.ReadToEnd()',
            '$msg = $null; $payload = $null; $topic = $null',
            'if ($__fcRaw) {',
            '  try { $msg = $__fcRaw | ConvertFrom-Json; $payload = $msg.payload; $topic = $msg.topic } catch { $payload = $__fcRaw }',
            '}',
          ].join('\n');
          const encoded = Buffer.from(`${preamble}\n${userCode}`, 'utf16le').toString('base64');
          const res = await this.runChildProcess(
            isWin ? ['pwsh.exe', 'powershell.exe'] : ['pwsh'],
            ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
            { cwd, stdin: stdinPayload, timeoutMs: remaining(), maxBytes: MAX_BYTES },
          );
          finish(res, 'run');
          break;
        }

        case 'javascript': {
          const file = path.join(tmpDir, 'main.mjs');
          const header = [
            "import __fcFs from 'node:fs';",
            "const __fcRaw = __fcFs.readFileSync(0, 'utf8');",
            'let msg = {};',
            'try { msg = __fcRaw ? JSON.parse(__fcRaw) : {}; } catch { msg = { payload: __fcRaw }; }',
            'const payload = msg?.payload;',
            'const topic = msg?.topic;',
            '',
          ].join('\n');
          fs.writeFileSync(file, `${header}${userCode}\n`, 'utf8');
          const res = await this.runChildProcess([process.execPath, 'node'], [file], {
            cwd,
            stdin: stdinPayload,
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          finish(res, 'run');
          break;
        }

        case 'bash': {
          const file = path.join(tmpDir, 'main.sh');
          fs.writeFileSync(file, `${userCode}\n`, 'utf8');
          const res = await this.runChildProcess(['bash', 'sh'], [file], {
            cwd,
            stdin: stdinPayload,
            env: { ...process.env, MSG_JSON: stdinPayload },
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          finish(res, 'run');
          break;
        }

        case 'ruby': {
          const file = path.join(tmpDir, 'main.rb');
          const header = [
            "require 'json'",
            '__fc_raw = STDIN.read',
            'begin',
            '  msg = __fc_raw.empty? ? {} : JSON.parse(__fc_raw)',
            'rescue StandardError',
            '  msg = { "payload" => __fc_raw }',
            'end',
            'payload = msg.is_a?(Hash) ? msg["payload"] : msg',
            'topic = msg.is_a?(Hash) ? msg["topic"] : nil',
            '',
          ].join('\n');
          fs.writeFileSync(file, `${header}${userCode}\n`, 'utf8');
          const res = await this.runChildProcess(['ruby'], [file], {
            cwd,
            stdin: stdinPayload,
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          finish(res, 'run');
          break;
        }

        case 'php': {
          const file = path.join(tmpDir, 'main.php');
          const body = userCode.replace(/^\s*<\?php\s*/i, '');
          const header = [
            '<?php',
            "$__fcRaw = stream_get_contents(STDIN);",
            "$msg = $__fcRaw ? json_decode($__fcRaw, true) : [];",
            "if (!is_array($msg)) { $msg = ['payload' => $__fcRaw]; }",
            "$payload = $msg['payload'] ?? null;",
            "$topic = $msg['topic'] ?? null;",
            '',
          ].join('\n');
          fs.writeFileSync(file, `${header}${body}\n`, 'utf8');
          const res = await this.runChildProcess(['php'], [file], {
            cwd,
            stdin: stdinPayload,
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          finish(res, 'run');
          break;
        }

        case 'c': {
          const src = path.join(tmpDir, 'main.c');
          const bin = path.join(tmpDir, `app${binExt}`);
          fs.writeFileSync(src, userCode, 'utf8');
          this.setNodeStatus(node.id, { fill: 'blue', shape: 'dot', text: 'compiling C...' });
          const cmp = await this.runChildProcess(['gcc', 'cc'], [src, '-O2', '-o', bin], {
            cwd: tmpDir,
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          if (!cmp.ok) {
            finish(cmp, 'compile');
            break;
          }
          const run = await this.runChildProcess([bin], [], {
            cwd,
            stdin: stdinPayload,
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          finish(run, 'run');
          break;
        }

        case 'cpp': {
          const src = path.join(tmpDir, 'main.cpp');
          const bin = path.join(tmpDir, `app${binExt}`);
          fs.writeFileSync(src, userCode, 'utf8');
          this.setNodeStatus(node.id, { fill: 'blue', shape: 'dot', text: 'compiling C++...' });
          const cmp = await this.runChildProcess(['g++', 'clang++'], ['-std=c++17', src, '-O2', '-o', bin], {
            cwd: tmpDir,
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          if (!cmp.ok) {
            finish(cmp, 'compile');
            break;
          }
          const run = await this.runChildProcess([bin], [], {
            cwd,
            stdin: stdinPayload,
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          finish(run, 'run');
          break;
        }

        case 'java': {
          const classMatch = userCode.match(/\bpublic\s+class\s+([A-Za-z_]\w*)/);
          const className = classMatch ? classMatch[1] : 'Main';
          const src = path.join(tmpDir, `${className}.java`);
          fs.writeFileSync(src, userCode, 'utf8');
          this.setNodeStatus(node.id, { fill: 'blue', shape: 'dot', text: 'compiling Java...' });
          const cmp = await this.runChildProcess(['javac'], [src], {
            cwd: tmpDir,
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          if (!cmp.ok) {
            finish(cmp, 'compile');
            break;
          }
          const run = await this.runChildProcess(['java'], ['-cp', tmpDir, className], {
            cwd,
            stdin: stdinPayload,
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          finish(run, 'run');
          break;
        }

        case 'csharp': {
          const csFile = path.join(tmpDir, 'Program.cs');
          const csproj = path.join(tmpDir, 'FlowScript.csproj');
          fs.writeFileSync(csFile, userCode, 'utf8');
          fs.writeFileSync(
            csproj,
            `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net8.0</TargetFramework>
    <ImplicitUsings>enable</ImplicitUsings>
    <Nullable>disable</Nullable>
  </PropertyGroup>
</Project>`,
            'utf8',
          );
          this.setNodeStatus(node.id, { fill: 'blue', shape: 'dot', text: 'running C#...' });
          const res = await this.runChildProcess(['dotnet'], ['run', '--nologo', '--project', csproj], {
            cwd,
            stdin: stdinPayload,
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          finish(res, 'run');
          break;
        }

        case 'go': {
          const src = path.join(tmpDir, 'main.go');
          fs.writeFileSync(src, userCode, 'utf8');
          const res = await this.runChildProcess(['go'], ['run', src], {
            cwd,
            stdin: stdinPayload,
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          finish(res, 'run');
          break;
        }

        case 'rust': {
          const src = path.join(tmpDir, 'main.rs');
          const bin = path.join(tmpDir, `app${binExt}`);
          fs.writeFileSync(src, userCode, 'utf8');
          this.setNodeStatus(node.id, { fill: 'blue', shape: 'dot', text: 'compiling Rust...' });
          const cmp = await this.runChildProcess(['rustc'], [src, '-o', bin], {
            cwd: tmpDir,
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          if (!cmp.ok) {
            finish(cmp, 'compile');
            break;
          }
          const run = await this.runChildProcess([bin], [], {
            cwd,
            stdin: stdinPayload,
            timeoutMs: remaining(),
            maxBytes: MAX_BYTES,
          });
          finish(run, 'run');
          break;
        }

        default:
          this.emitError(node, new Error(`Unsupported script language: ${lang}`), msg);
      }
    } catch (err) {
      this.emitError(node, err, msg);
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore temp cleanup error
      }
    }
  }
}
