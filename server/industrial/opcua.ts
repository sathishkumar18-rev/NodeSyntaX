import type { FlowNode, NodeStatus } from '../../src/types/flow.ts';

export interface OpcuaHooks {
  setStatus: (nodeId: string, status: NodeStatus) => void;
  emitError: (node: FlowNode, err: unknown, msg?: Record<string, unknown>) => void;
  send: (node: FlowNode, output: unknown) => void;
  isRunning: () => boolean;
}

interface OpcuaVarRecord {
  name: string;
  nodeId: string;
  dataTypeName: string;
  dataType: unknown;
  value: unknown;
}

interface OpcuaServerEntry {
  nodeId: string;
  port: number;
  resourcePath: string;
  endpointUrl: string;
  server: {
    shutdown: () => Promise<void>;
    getEndpointUrl?: () => string;
  };
  namespace: {
    index: number;
    addVariable: (opts: Record<string, unknown>) => { nodeId?: { toString: () => string } };
  };
  device: unknown;
  variables: Map<string, OpcuaVarRecord>;
  Variant: new (opts: { dataType: unknown; value: unknown }) => unknown;
  DataType: Record<string, unknown>;
  StatusCodes: Record<string, unknown>;
}

interface OpcuaSubEntry {
  client: { disconnect: () => Promise<void> };
  session: { close: () => Promise<void> };
  subscription: { terminate: () => Promise<void> };
}

function coerceValue(
  raw: unknown,
  explicitType: string | undefined,
  DataType: Record<string, unknown>,
): { dataTypeName: string; dataType: unknown; value: unknown } {
  const wanted = String(explicitType || '').trim();
  const pick = (name: string) => (DataType[name] !== undefined ? DataType[name] : DataType.String);

  if (wanted) {
    if (wanted === 'Boolean') {
      const b = typeof raw === 'boolean' ? raw : String(raw).toLowerCase() === 'true' || raw === 1 || raw === '1';
      return { dataTypeName: 'Boolean', dataType: pick('Boolean'), value: b };
    }
    if (['Int16', 'Int32', 'UInt16', 'UInt32', 'SByte', 'Byte'].includes(wanted)) {
      const n = Number(raw);
      return { dataTypeName: wanted, dataType: pick(wanted), value: Number.isFinite(n) ? Math.trunc(n) : 0 };
    }
    if (wanted === 'Int64' || wanted === 'UInt64') {
      if (typeof raw === 'bigint') {
        return { dataTypeName: wanted, dataType: pick(wanted), value: raw };
      }
      const n = Number(raw);
      return { dataTypeName: wanted, dataType: pick(wanted), value: Number.isFinite(n) ? Math.trunc(n) : 0 };
    }
    if (wanted === 'Float' || wanted === 'Double') {
      const n = Number(raw);
      return { dataTypeName: wanted, dataType: pick(wanted), value: Number.isFinite(n) ? n : 0 };
    }
    if (wanted === 'DateTime') {
      const d = raw instanceof Date ? raw : new Date(String(raw ?? Date.now()));
      return {
        dataTypeName: 'DateTime',
        dataType: pick('DateTime'),
        value: Number.isNaN(d.getTime()) ? new Date() : d,
      };
    }
    if (wanted === 'String') {
      const s =
        typeof raw === 'string'
          ? raw
          : typeof raw === 'bigint'
          ? raw.toString()
          : JSON.stringify(raw ?? '');
      return { dataTypeName: 'String', dataType: pick('String'), value: s };
    }
  }

  if (typeof raw === 'boolean') {
    return { dataTypeName: 'Boolean', dataType: pick('Boolean'), value: raw };
  }
  if (typeof raw === 'bigint') {
    return { dataTypeName: 'String', dataType: pick('String'), value: raw.toString() };
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return { dataTypeName: 'Double', dataType: pick('Double'), value: 0 };
    }
    return { dataTypeName: 'Double', dataType: pick('Double'), value: raw };
  }
  if (raw instanceof Date) {
    return {
      dataTypeName: 'DateTime',
      dataType: pick('DateTime'),
      value: Number.isNaN(raw.getTime()) ? new Date() : raw,
    };
  }
  if (raw === null || raw === undefined) {
    return { dataTypeName: 'String', dataType: pick('String'), value: '' };
  }
  if (typeof raw === 'object') {
    try {
      return { dataTypeName: 'String', dataType: pick('String'), value: JSON.stringify(raw) };
    } catch {
      return { dataTypeName: 'String', dataType: pick('String'), value: String(raw) };
    }
  }
  return { dataTypeName: 'String', dataType: pick('String'), value: String(raw) };
}

function resolveDataTypeName(rawDataType: unknown, DataType: Record<string, unknown>): string | undefined {
  if (typeof rawDataType === 'string' && rawDataType.trim()) return rawDataType.trim();
  if (typeof rawDataType === 'number') {
    for (const [k, v] of Object.entries(DataType)) {
      if (v === rawDataType && k !== 'Null') return k;
    }
  }
  return undefined;
}

function normalizeVarName(raw: unknown): { name: string; explicitNodeId?: string } {
  const s = String(raw ?? '').trim();
  if (!s) return { name: 'Value' };
  const nidMatch = s.match(/^ns=\d+;[sibg]=(.+)$/i);
  if (nidMatch) {
    return { name: nidMatch[1].trim() || 'Value', explicitNodeId: s };
  }
  return { name: s };
}

function shortPreview(val: unknown): string {
  const s = typeof val === 'string' ? val : JSON.stringify(val);
  if (!s) return '""';
  return s.length > 18 ? `${s.slice(0, 17)}…` : s;
}

function snapshotVariables(entry: OpcuaServerEntry): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, rec] of entry.variables.entries()) {
    out[k] = rec.value;
  }
  return out;
}

export class OpcuaManager {
  private servers: Map<string, OpcuaServerEntry> = new Map();
  private starting: Map<string, Promise<OpcuaServerEntry>> = new Map();
  private subscriptions: Map<string, OpcuaSubEntry> = new Map();
  private hooks: OpcuaHooks;

  constructor(hooks: OpcuaHooks) {
    this.hooks = hooks;
  }

  public disposeAll(): void {
    for (const sub of this.subscriptions.values()) {
      void sub.subscription.terminate().catch(() => {});
      void sub.session.close().catch(() => {});
      void sub.client.disconnect().catch(() => {});
    }
    this.subscriptions.clear();

    for (const entry of this.servers.values()) {
      void entry.server.shutdown().catch(() => {});
    }
    this.servers.clear();
    this.starting.clear();
  }

  private async ensureServer(
    node: FlowNode,
    mod: Record<string, unknown>,
    portOverride?: number,
  ): Promise<OpcuaServerEntry> {
    const existing = this.servers.get(node.id);
    if (existing) return existing;

    const inflight = this.starting.get(node.id);
    if (inflight) return inflight;

    const rawPort = portOverride ?? Number(node.port);
    if (!Number.isFinite(rawPort) || rawPort <= 0 || rawPort > 65535) {
      throw new Error('Valid OPC UA Server listen port (1-65535) is required.');
    }
    const port = Math.trunc(rawPort);
    const resourcePathRaw = String(node.resourcePath || '/UA/NodeSyntaX').trim() || '/UA/NodeSyntaX';
    const resourcePath = resourcePathRaw.startsWith('/') ? resourcePathRaw : `/${resourcePathRaw}`;
    const namespaceUri = String(node.namespaceUri || '').trim();
    const allowAnonymous = node.allowAnonymous !== false && String(node.allowAnonymous) !== 'false';

    const OPCUAServer = mod.OPCUAServer as new (opts: Record<string, unknown>) => {
      initialize: () => Promise<void>;
      start: () => Promise<void>;
      shutdown: () => Promise<void>;
      getEndpointUrl?: () => string;
      engine: {
        addressSpace: {
          rootFolder: { objects: unknown };
          getOwnNamespace: () => OpcuaServerEntry['namespace'] & {
            addObject: (opts: Record<string, unknown>) => unknown;
          };
          registerNamespace: (uri: string) => OpcuaServerEntry['namespace'] & {
            addObject: (opts: Record<string, unknown>) => unknown;
          };
        };
      };
    };
    const DataType = (mod.DataType || {}) as Record<string, unknown>;
    const Variant = mod.Variant as OpcuaServerEntry['Variant'];
    const StatusCodes = (mod.StatusCodes || { Good: { value: 0 } }) as Record<string, unknown>;

    if (typeof OPCUAServer !== 'function' || typeof Variant !== 'function') {
      throw new Error('Loaded node-opcua module does not export OPCUAServer / Variant.');
    }

    const promise = (async () => {
      this.hooks.setStatus(node.id, { fill: 'blue', shape: 'ring', text: `starting :${port}...` });
      const server = new OPCUAServer({
        port,
        resourcePath,
        allowAnonymous,
        buildInfo: {
          productName: 'NodeSyntaX OPC UA Server',
          buildNumber: '1',
          buildDate: new Date(),
        },
      });

      await server.initialize();
      if (!this.hooks.isRunning()) {
        await server.shutdown().catch(() => {});
        throw new Error('Runtime stopped during OPC UA Server startup.');
      }

      const addressSpace = server.engine.addressSpace;
      const namespace = namespaceUri
        ? addressSpace.registerNamespace(namespaceUri)
        : addressSpace.getOwnNamespace();

      const deviceName = String(node.name || 'NodeSyntaXDevice').trim() || 'NodeSyntaXDevice';
      const device = namespace.addObject({
        organizedBy: addressSpace.rootFolder.objects,
        browseName: deviceName,
      });

      await server.start();
      if (!this.hooks.isRunning()) {
        await server.shutdown().catch(() => {});
        throw new Error('Runtime stopped during OPC UA Server startup.');
      }

      const endpointUrl =
        typeof server.getEndpointUrl === 'function'
          ? server.getEndpointUrl()
          : `opc.tcp://localhost:${port}${resourcePath}`;

      const entry: OpcuaServerEntry = {
        nodeId: node.id,
        port,
        resourcePath,
        endpointUrl,
        server,
        namespace,
        device,
        variables: new Map(),
        Variant,
        DataType,
        StatusCodes,
      };
      this.servers.set(node.id, entry);
      this.starting.delete(node.id);
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `listening :${port}` });
      return entry;
    })();

    this.starting.set(node.id, promise);
    try {
      return await promise;
    } catch (err) {
      this.starting.delete(node.id);
      const code = (err as { code?: string })?.code;
      if (code === 'EADDRINUSE') {
        throw new Error(`OPC UA Server port ${port} is already in use (EADDRINUSE).`);
      }
      if (code === 'EACCES') {
        throw new Error(`Permission denied binding OPC UA Server port ${port} (EACCES).`);
      }
      throw err;
    }
  }

  private upsertServerVariable(
    node: FlowNode,
    entry: OpcuaServerEntry,
    rawKey: unknown,
    rawValue: unknown,
    explicitType?: string,
  ): OpcuaVarRecord {
    const { name, explicitNodeId } = normalizeVarName(rawKey);
    const existing = entry.variables.get(name);
    if (existing) {
      const coerced = coerceValue(rawValue, explicitType || existing.dataTypeName, entry.DataType);
      existing.value = coerced.value;
      return existing;
    }

    const coerced = coerceValue(rawValue, explicitType, entry.DataType);
    const nodeIdStr = explicitNodeId || `ns=${entry.namespace.index};s=${name}`;
    const record: OpcuaVarRecord = {
      name,
      nodeId: nodeIdStr,
      dataTypeName: coerced.dataTypeName,
      dataType: coerced.dataType,
      value: coerced.value,
    };

    const uaNode = entry.namespace.addVariable({
      componentOf: entry.device,
      browseName: name,
      nodeId: nodeIdStr,
      dataType: coerced.dataTypeName,
      minimumSamplingInterval: 100,
      value: {
        get: () => new entry.Variant({ dataType: record.dataType, value: record.value }),
        set: (variant: { value?: unknown }) => {
          record.value = variant?.value;
          this.hooks.setStatus(node.id, {
            fill: 'green',
            shape: 'dot',
            text: `client→ ${record.name}=${shortPreview(record.value)}`,
          });
          this.hooks.send(node, {
            topic: record.name,
            variable: record.name,
            nodeId: record.nodeId,
            payload: record.value,
            dataType: record.dataTypeName,
            endpointUrl: entry.endpointUrl,
            source: 'opcua-client',
          });
          return entry.StatusCodes.Good;
        },
      },
    });

    if (uaNode?.nodeId && typeof uaNode.nodeId.toString === 'function') {
      record.nodeId = uaNode.nodeId.toString();
    }
    entry.variables.set(name, record);
    return record;
  }

  public async initServer(node: FlowNode, mod: Record<string, unknown>): Promise<void> {
    try {
      const entry = await this.ensureServer(node, mod);
      if (!this.hooks.isRunning()) return;
      this.hooks.send(node, {
        topic: 'opcua/status',
        payload: {
          event: 'started',
          endpointUrl: entry.endpointUrl,
          port: entry.port,
          resourcePath: entry.resourcePath,
        },
        endpointUrl: entry.endpointUrl,
      });
    } catch (err) {
      if (!this.hooks.isRunning()) return;
      this.hooks.setStatus(node.id, {
        fill: 'red',
        shape: 'dot',
        text: err instanceof Error ? err.message.slice(0, 28) : 'server error',
      });
      this.hooks.emitError(node, err);
    }
  }

  public async execServer(
    node: FlowNode,
    msg: Record<string, unknown>,
    mod: Record<string, unknown>,
  ): Promise<void> {
    const portOverride = msg.port !== undefined && msg.port !== '' ? Number(msg.port) : undefined;
    const entry = await this.ensureServer(node, mod, portOverride);

    const action = String(msg.action || '').toLowerCase();
    if (action === 'status' || action === 'list') {
      const vars = snapshotVariables(entry);
      this.hooks.setStatus(node.id, {
        fill: 'green',
        shape: 'dot',
        text: `:${entry.port} · ${entry.variables.size} tag${entry.variables.size === 1 ? '' : 's'}`,
      });
      this.hooks.send(node, {
        ...msg,
        endpointUrl: entry.endpointUrl,
        payload: {
          endpointUrl: entry.endpointUrl,
          port: entry.port,
          resourcePath: entry.resourcePath,
          variables: vars,
        },
      });
      return;
    }

    const explicitKey = msg.nodeId || msg.variable || msg.browseName || msg.topic;
    const explicitType = typeof msg.dataType === 'string' ? msg.dataType : undefined;

    if (
      !explicitKey &&
      msg.payload &&
      typeof msg.payload === 'object' &&
      !Array.isArray(msg.payload) &&
      !(msg.payload instanceof Buffer)
    ) {
      const entries = Object.entries(msg.payload as Record<string, unknown>);
      for (const [k, v] of entries) {
        this.upsertServerVariable(node, entry, k, v);
      }
      const vars = snapshotVariables(entry);
      this.hooks.setStatus(node.id, {
        fill: 'green',
        shape: 'dot',
        text: `:${entry.port} · ${entry.variables.size} tag${entry.variables.size === 1 ? '' : 's'}`,
      });
      this.hooks.send(node, {
        ...msg,
        endpointUrl: entry.endpointUrl,
        variables: vars,
      });
      return;
    }

    const rec = this.upsertServerVariable(node, entry, explicitKey || 'Value', msg.payload, explicitType);
    this.hooks.setStatus(node.id, {
      fill: 'green',
      shape: 'dot',
      text: `${rec.name}=${shortPreview(rec.value)}`,
    });
    this.hooks.send(node, {
      ...msg,
      topic: rec.name,
      variable: rec.name,
      nodeId: rec.nodeId,
      dataType: rec.dataTypeName,
      payload: rec.value,
      endpointUrl: entry.endpointUrl,
      variables: snapshotVariables(entry),
    });
  }

  public async execClient(
    node: FlowNode,
    msg: Record<string, unknown>,
    mod: Record<string, unknown>,
  ): Promise<void> {
    const endpoint = String(msg.endpoint || node.endpoint || '').trim();
    if (!endpoint) throw new Error('OPC UA Client Endpoint URL (opc.tcp://...) is required.');
    const action = String(msg.action || node.action || 'read').toLowerCase();
    const nodeId = String(msg.nodeId || node.nodeId || msg.topic || '').trim();
    const securityModeName = String(msg.securityMode || node.securityMode || 'None');
    const username = String(msg.username || node.username || '').trim();
    const password = String(msg.password || node.password || '');

    const OPCUAClient = mod.OPCUAClient as {
      create: (opts: Record<string, unknown>) => {
        connect: (ep: string) => Promise<void>;
        disconnect: () => Promise<void>;
          createSession: (identity?: Record<string, unknown>) => Promise<{
            read: (req: Record<string, unknown>) => Promise<{
              value?: { value?: unknown; dataType?: unknown };
              statusCode?: { name?: string; toString?: () => string };
              sourceTimestamp?: Date;
            }>;
            write: (req: Record<string, unknown>) => Promise<{ name?: string; toString?: () => string }>;
            browse: (id: string) => Promise<{
              references?: Array<{
                browseName?: { toString?: () => string };
                displayName?: { text?: string };
                nodeId?: { toString?: () => string };
                nodeClass?: unknown;
              }>;
            }>;
            createSubscription2?: (opts: Record<string, unknown>) => Promise<{
              terminate: () => Promise<void>;
              monitor: (
                item: Record<string, unknown>,
                params: Record<string, unknown>,
                timestamps: unknown,
              ) => Promise<{
                on: (event: string, cb: (dv: {
                  value?: { value?: unknown; dataType?: unknown };
                  statusCode?: { name?: string; toString?: () => string };
                  sourceTimestamp?: Date;
                }) => void) => void;
              }>;
            }>;
            close: () => Promise<void>;
          }>;
        };
      };
    if (!OPCUAClient || typeof OPCUAClient.create !== 'function') {
      throw new Error('Loaded node-opcua module does not export OPCUAClient.');
    }

    const MessageSecurityMode = (mod.MessageSecurityMode || {}) as Record<string, unknown>;
    const SecurityPolicy = (mod.SecurityPolicy || {}) as Record<string, unknown>;
    const AttributeIds = (mod.AttributeIds || { Value: 13 }) as Record<string, unknown>;
    const DataType = (mod.DataType || {}) as Record<string, unknown>;
    const UserTokenType = (mod.UserTokenType || { UserName: 1 }) as Record<string, unknown>;
    const ClientSubscription = mod.ClientSubscription as {
      create: (session: unknown, opts: Record<string, unknown>) => {
        terminate: () => Promise<void>;
        monitor: (
          item: Record<string, unknown>,
          params: Record<string, unknown>,
          timestamps: unknown,
        ) => Promise<{
          on: (event: string, cb: (dv: {
            value?: { value?: unknown; dataType?: unknown };
            statusCode?: { name?: string; toString?: () => string };
            sourceTimestamp?: Date;
          }) => void) => void;
        }>;
      };
    } | undefined;
    const TimestampsToReturn = (mod.TimestampsToReturn || { Both: 2 }) as Record<string, unknown>;

    const securityPolicyName = String(msg.securityPolicy || node.securityPolicy || '').trim();
    const resolvedSecurityMode = MessageSecurityMode[securityModeName] ?? MessageSecurityMode.None;
    const needsPolicy = securityModeName === 'Sign' || securityModeName === 'SignAndEncrypt';
    const resolvedSecurityPolicy = securityPolicyName && SecurityPolicy[securityPolicyName] !== undefined
      ? SecurityPolicy[securityPolicyName]
      : needsPolicy
      ? SecurityPolicy.Basic256Sha256 ?? SecurityPolicy.Basic256 ?? SecurityPolicy.Basic128Rsa15
      : SecurityPolicy.None;

    const client = OPCUAClient.create({
      endpointMustExist: false,
      securityMode: resolvedSecurityMode,
      ...(resolvedSecurityPolicy !== undefined ? { securityPolicy: resolvedSecurityPolicy } : {}),
      connectionStrategy: { maxRetry: 1, initialDelay: 500 },
    });

    this.hooks.setStatus(node.id, { fill: 'blue', shape: 'ring', text: `${action}...` });
    await client.connect(endpoint);
    if (!this.hooks.isRunning()) {
      await client.disconnect().catch(() => {});
      return;
    }
    const identity = username
      ? { type: UserTokenType.UserName ?? 1, userName: username, password }
      : undefined;
    let session: Awaited<ReturnType<typeof client.createSession>>;
    try {
      session = await client.createSession(identity);
    } catch (err) {
      await client.disconnect().catch(() => {});
      throw err;
    }
    if (!this.hooks.isRunning()) {
      await session.close().catch(() => {});
      await client.disconnect().catch(() => {});
      return;
    }

    if (action === 'subscribe') {
      if (!nodeId) {
        await session.close().catch(() => {});
        await client.disconnect().catch(() => {});
        throw new Error('NodeId is required for OPC UA subscribe.');
      }
      if (typeof session.createSubscription2 !== 'function' && (!ClientSubscription || typeof ClientSubscription.create !== 'function')) {
        await session.close().catch(() => {});
        await client.disconnect().catch(() => {});
        throw new Error('Loaded node-opcua package does not support subscriptions.');
      }
      const prev = this.subscriptions.get(node.id);
      if (prev) {
        this.subscriptions.delete(node.id);
        await prev.subscription.terminate().catch(() => {});
        await prev.session.close().catch(() => {});
        await prev.client.disconnect().catch(() => {});
      }
      let subscription: {
        terminate: () => Promise<void>;
        monitor: (
          item: Record<string, unknown>,
          params: Record<string, unknown>,
          timestamps: unknown,
        ) => Promise<{
          on: (event: string, cb: (dv: {
            value?: { value?: unknown; dataType?: unknown };
            statusCode?: { name?: string; toString?: () => string };
            sourceTimestamp?: Date;
          }) => void) => void;
        }>;
      } | null = null;
      try {
        const subOpts = {
          requestedPublishingInterval: 500,
          requestedLifetimeCount: 100,
          requestedMaxKeepAliveCount: 10,
          publishingEnabled: true,
        };
        subscription =
          typeof session.createSubscription2 === 'function'
            ? await session.createSubscription2(subOpts)
            : ClientSubscription!.create(session, subOpts);
        const monitored = await subscription.monitor(
          { nodeId, attributeId: AttributeIds.Value ?? 13 },
          { samplingInterval: 250, discardOldest: true, queueSize: 10 },
          TimestampsToReturn.Both ?? 2,
        );
        if (!this.hooks.isRunning()) {
          await subscription.terminate().catch(() => {});
          await session.close().catch(() => {});
          await client.disconnect().catch(() => {});
          return;
        }
        monitored.on('changed', (dv) => {
          if (!this.hooks.isRunning()) return;
          const val = dv.value?.value;
          this.hooks.setStatus(node.id, {
            fill: 'green',
            shape: 'dot',
            text: `${shortPreview(val)}`,
          });
          this.hooks.send(node, {
            topic: nodeId,
            nodeId,
            endpoint,
            payload: val,
            statusCode: dv.statusCode?.name || dv.statusCode?.toString?.(),
            sourceTimestamp: dv.sourceTimestamp,
          });
        });
        this.subscriptions.set(node.id, { client, session, subscription });
        this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `sub: ${nodeId.slice(0, 16)}` });
        return;
      } catch (err) {
        if (subscription) await subscription.terminate().catch(() => {});
        await session.close().catch(() => {});
        await client.disconnect().catch(() => {});
        throw err;
      }
    }

    try {
      if (action === 'read') {
        if (!nodeId) throw new Error('NodeId is required for OPC UA read.');
        const dv = await session.read({ nodeId, attributeId: AttributeIds.Value ?? 13 });
        const val = dv.value?.value;
        this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: shortPreview(val) });
        this.hooks.send(node, {
          ...msg,
          topic: nodeId,
          nodeId,
          endpoint,
          payload: val,
          statusCode: dv.statusCode?.name || dv.statusCode?.toString?.(),
          sourceTimestamp: dv.sourceTimestamp,
        });
        return;
      }

      if (action === 'write') {
        if (!nodeId) throw new Error('NodeId is required for OPC UA write.');
        let targetType = typeof msg.dataType === 'string' && msg.dataType.trim() ? msg.dataType.trim() : undefined;
        if (!targetType) {
          try {
            const currentDv = await session.read({ nodeId, attributeId: AttributeIds.Value ?? 13 });
            targetType = resolveDataTypeName(currentDv?.value?.dataType, DataType);
          } catch {
            // Fall back to JS-type coercion if reading current DataType fails
          }
        }
        const coerced = coerceValue(msg.payload, targetType, DataType);
        const sc = await session.write({
          nodeId,
          attributeId: AttributeIds.Value ?? 13,
          value: { value: { dataType: coerced.dataType, value: coerced.value } },
        });
        const statusStr = sc?.name || sc?.toString?.() || 'Good';
        this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `wrote ${shortPreview(coerced.value)}` });
        this.hooks.send(node, {
          ...msg,
          topic: nodeId,
          nodeId,
          endpoint,
          dataType: coerced.dataTypeName,
          statusCode: statusStr,
          payload: coerced.value,
        });
        return;
      }

      if (action === 'browse') {
        const target = nodeId || 'ObjectsFolder';
        const res = await session.browse(target);
        const refs = (res.references || []).map((r) => ({
          browseName: r.browseName?.toString?.() || '',
          displayName: r.displayName?.text || '',
          nodeId: r.nodeId?.toString?.() || '',
          nodeClass: r.nodeClass,
        }));
        this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `${refs.length} items` });
        this.hooks.send(node, {
          ...msg,
          nodeId: target,
          endpoint,
          payload: refs,
        });
        return;
      }

      throw new Error(`Unsupported OPC UA action: ${action}`);
    } finally {
      await session.close().catch(() => {});
      await client.disconnect().catch(() => {});
    }
  }
}
