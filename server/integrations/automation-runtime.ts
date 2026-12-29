import crypto from 'node:crypto';
import type express from 'express';
import type { FlowNode, NodeStatus } from '../../src/types/flow.ts';
import { generateId, validateExternalUrl } from '../red-utils.ts';
import type { AgentToolBridge } from './ai-tools.ts';

interface WebhookRegistration {
  node: FlowNode;
  method: string;
  normPath: string;
}

interface McpServerRegistration {
  node: FlowNode;
  normPath: string;
  serverName: string;
  version: string;
  bearerToken: string;
  instructions: string;
  timeout: number;
  staticTools: Array<{
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
  }>;
  resources: Array<{
    uri: string;
    name: string;
    description?: string;
    mimeType?: string;
    text?: string;
  }>;
  prompts: Array<{
    name: string;
    description?: string;
    text?: string;
  }>;
}

interface McpToolRegistration {
  node: FlowNode;
  serverPath: string;
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

interface PendingMcpCall {
  resolve: (res: { result: unknown; isError?: boolean }) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

function normalizePath(raw: unknown): string {
  const cleaned = String(raw || '').trim().replace(/^\/+|\/+$/g, '');
  return cleaned ? `/${cleaned}` : '';
}

function resolveOpt(
  node: FlowNode,
  msg: Record<string, unknown>,
  key: string,
  fallback = '',
): string {
  const opts =
    msg.options && typeof msg.options === 'object'
      ? (msg.options as Record<string, unknown>)
      : undefined;
  const raw =
    opts && opts[key] !== undefined ? opts[key] : msg[key] !== undefined ? msg[key] : node[key];
  if (raw === undefined || raw === null) return fallback;
  return String(raw).trim();
}

function resolveNum(
  node: FlowNode,
  msg: Record<string, unknown>,
  key: string,
  fallback: number,
): number {
  const opts =
    msg.options && typeof msg.options === 'object'
      ? (msg.options as Record<string, unknown>)
      : undefined;
  const raw =
    opts && opts[key] !== undefined ? opts[key] : msg[key] !== undefined ? msg[key] : node[key];
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hb = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    try {
      return JSON.parse(trimmed) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export interface AutomationRuntimeCallbacks {
  sendFromNode: (node: FlowNode, msg: unknown) => void;
  setNodeStatus: (nodeId: string, status: NodeStatus) => void;
  emitError: (node: FlowNode, err: unknown, msg?: Record<string, unknown>) => void;
}

export class AutomationRuntime {
  private callbacks: AutomationRuntimeCallbacks;
  private webhooks: WebhookRegistration[] = [];
  private mcpServers: Map<string, McpServerRegistration> = new Map();
  private mcpTools: McpToolRegistration[] = [];
  private pendingCalls: Map<string, PendingMcpCall> = new Map();

  constructor(callbacks: AutomationRuntimeCallbacks) {
    this.callbacks = callbacks;
  }

  disposeAll(): void {
    this.webhooks = [];
    this.mcpServers.clear();
    this.mcpTools = [];
    for (const pending of this.pendingCalls.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Flow redeployed or stopped'));
    }
    this.pendingCalls.clear();
  }

  getWebhookPaths(): string[] {
    return this.webhooks.map((w) => `${w.method} /webhook${w.normPath}`);
  }

  getMcpPaths(): string[] {
    return Array.from(this.mcpServers.keys()).map((p) => `/mcp${p}`);
  }

  initNode(node: FlowNode): boolean {
    if (node.type === 'ifttt out') {
      const event = String(node.event || '').trim();
      const key = String(node.webhookKey || '').trim();
      if (!event || !key) {
        this.callbacks.setNodeStatus(node.id, {
          fill: 'red',
          shape: 'ring',
          text: !event ? 'set event' : 'set IFTTT key',
        });
      } else {
        this.callbacks.setNodeStatus(node.id, { fill: 'grey', shape: 'ring', text: 'ready' });
      }
      return true;
    }

    if (node.type === 'webhook out') {
      const url = String(node.url || '').trim();
      if (!url) {
        this.callbacks.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: 'set URL' });
      } else {
        this.callbacks.setNodeStatus(node.id, { fill: 'grey', shape: 'ring', text: 'ready' });
      }
      return true;
    }

    if (node.type === 'webhook in') {
      const normPath = normalizePath(node.path);
      if (!normPath) {
        this.callbacks.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: 'set path' });
        return true;
      }
      const method = String(node.method || 'POST').toUpperCase();
      this.webhooks.push({ node, method, normPath });
      this.callbacks.setNodeStatus(node.id, {
        fill: 'green',
        shape: 'ring',
        text: `${method} /webhook${normPath}`.slice(0, 32),
      });
      return true;
    }

    if (node.type === 'mcp server') {
      const normPath = normalizePath(node.path);
      if (!normPath) {
        this.callbacks.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: 'set path' });
        return true;
      }
      const reg: McpServerRegistration = {
        node,
        normPath,
        serverName: String(node.serverName || 'nodesyntax-mcp').trim() || 'nodesyntax-mcp',
        version: String(node.version || '1.0.0').trim() || '1.0.0',
        bearerToken: String(node.bearerToken || '').trim(),
        instructions: String(node.instructions || '').trim(),
        timeout: Math.max(1000, Math.min(60000, Number(node.timeout) || 15000)),
        staticTools: safeParseJson(node.toolsJson, []),
        resources: safeParseJson(node.resourcesJson, []),
        prompts: safeParseJson(node.promptsJson, []),
      };
      this.mcpServers.set(normPath, reg);
      this.callbacks.setNodeStatus(node.id, {
        fill: 'green',
        shape: 'dot',
        text: `/mcp${normPath}`.slice(0, 32),
      });
      return true;
    }

    if (node.type === 'mcp tool') {
      const serverPath = normalizePath(node.serverPath);
      const toolName = String(node.toolName || '').trim();
      if (!serverPath || !toolName) {
        this.callbacks.setNodeStatus(node.id, {
          fill: 'red',
          shape: 'ring',
          text: !serverPath ? 'set serverPath' : 'set toolName',
        });
        return true;
      }
      const inputSchema = safeParseJson<Record<string, unknown>>(node.inputSchema, {
        type: 'object',
        properties: {},
      });
      this.mcpTools.push({
        node,
        serverPath,
        name: toolName,
        description: String(node.description || '').trim(),
        inputSchema,
      });
      this.callbacks.setNodeStatus(node.id, {
        fill: 'green',
        shape: 'ring',
        text: `${toolName}`.slice(0, 28),
      });
      return true;
    }

    if (node.type === 'mcp response') {
      this.callbacks.setNodeStatus(node.id, { fill: 'grey', shape: 'ring', text: 'ready' });
      return true;
    }

    if (node.type === 'mcp client') {
      const url = String(node.serverUrl || '').trim();
      if (!url) {
        this.callbacks.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: 'set server URL' });
      } else {
        this.callbacks.setNodeStatus(node.id, { fill: 'grey', shape: 'ring', text: 'ready' });
      }
      return true;
    }

    if (
      node.type === 'ai generate' ||
      node.type === 'ai agent' ||
      node.type === 'ai classify' ||
      node.type === 'ai extract' ||
      node.type === 'ai search' ||
      node.type === 'ai embed'
    ) {
      if (!process.env.GEMINI_API_KEY) {
        this.callbacks.setNodeStatus(node.id, {
          fill: 'red',
          shape: 'ring',
          text: 'set GEMINI_API_KEY',
        });
      } else if (node.type === 'ai classify' && String(node.labels || '').split(',').filter((s) => s.trim()).length < 2) {
        this.callbacks.setNodeStatus(node.id, {
          fill: 'red',
          shape: 'ring',
          text: 'set >= 2 labels',
        });
      } else {
        this.callbacks.setNodeStatus(node.id, { fill: 'grey', shape: 'ring', text: 'ready' });
      }
      return true;
    }

    return false;
  }

  getAgentToolBridge(): AgentToolBridge {
    return {
      listTools: (serverPathRaw: string) => {
        const norm = normalizePath(serverPathRaw);
        const server = this.mcpServers.get(norm);
        if (server) return this.collectServerTools(server);
        return this.mcpTools
          .filter((t) => t.serverPath === norm)
          .map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          }));
      },
      invokeTool: async (
        serverPathRaw: string,
        toolName: string,
        args: Record<string, unknown>,
        timeoutMs: number,
      ) => {
        const norm = normalizePath(serverPathRaw);
        const tool = this.mcpTools.find((t) => t.serverPath === norm && t.name === toolName);
        if (tool) {
          return this.dispatchToolToNode(tool.node, toolName, args, timeoutMs);
        }
        const server = this.mcpServers.get(norm);
        const staticTool = server?.staticTools.find((t) => t.name === toolName);
        if (server && staticTool) {
          return this.dispatchToolToNode(server.node, toolName, args, timeoutMs);
        }
        throw new Error(`MCP tool "${toolName}" not found on server "${norm}"`);
      },
    };
  }

  private dispatchToolToNode(
    node: FlowNode,
    toolName: string,
    args: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<{ result: unknown; isError?: boolean }> {
    const callId = generateId();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pendingCalls.has(callId)) {
          this.pendingCalls.delete(callId);
          reject(new Error(`Tool "${toolName}" timed out after ${timeoutMs}ms waiting for mcp response node`));
        }
      }, timeoutMs);

      this.pendingCalls.set(callId, { resolve, reject, timer });
      this.callbacks.setNodeStatus(node.id, {
        fill: 'blue',
        shape: 'dot',
        text: `call: ${toolName}`.slice(0, 28),
      });
      this.callbacks.sendFromNode(node, {
        _msgid: generateId(),
        _mcpCallId: callId,
        toolName,
        topic: toolName,
        payload: args,
      });
    });
  }

  resolveMcpResponse(node: FlowNode, msg: Record<string, unknown>): void {
    const callId = String(msg._mcpCallId || '').trim();
    if (!callId) {
      throw new Error('Missing msg._mcpCallId (connect downstream of an mcp tool or mcp server node)');
    }
    const pending = this.pendingCalls.get(callId);
    if (!pending) {
      throw new Error(`MCP call "${callId}" expired or already answered`);
    }
    this.pendingCalls.delete(callId);
    clearTimeout(pending.timer);
    const isError = Boolean(msg.isError || node.isError);
    pending.resolve({ result: msg.payload, isError });
    this.callbacks.setNodeStatus(node.id, {
      fill: isError ? 'yellow' : 'green',
      shape: 'dot',
      text: isError ? 'returned error' : 'replied',
    });
  }

  async sendIfttt(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const event = resolveOpt(node, msg, 'event') || String(msg.topic || '').trim();
    if (!event) throw new Error('IFTTT event name is required (set Event Name or msg.event)');
    const key = resolveOpt(node, msg, 'webhookKey') || resolveOpt(node, msg, 'key') || process.env.IFTTT_WEBHOOK_KEY || '';
    if (!key) throw new Error('IFTTT Webhook Key is required (set Key or msg.key)');

    const safeEvent = encodeURIComponent(event);
    const safeKey = encodeURIComponent(key);
    const payloadMode = resolveOpt(node, msg, 'payloadMode', 'values').toLowerCase();
    const timeout = Math.max(1000, Math.min(60000, resolveNum(node, msg, 'timeout', 10000)));

    const url =
      payloadMode === 'json'
        ? `https://maker.ifttt.com/trigger/${safeEvent}/json/with/key/${safeKey}`
        : `https://maker.ifttt.com/trigger/${safeEvent}/with/key/${safeKey}`;
    validateExternalUrl(url);

    let body: unknown;
    if (payloadMode === 'json') {
      body = msg.payload !== undefined ? msg.payload : {};
    } else {
      const v1 =
        resolveOpt(node, msg, 'value1') ||
        (msg.payload !== undefined && msg.payload !== null
          ? typeof msg.payload === 'object'
            ? JSON.stringify(msg.payload)
            : String(msg.payload)
          : '');
      const v2 = resolveOpt(node, msg, 'value2');
      const v3 = resolveOpt(node, msg, 'value3');
      body = { value1: v1, value2: v2, value3: v3 };
    }

    this.callbacks.setNodeStatus(node.id, { fill: 'blue', shape: 'ring', text: 'triggering...' });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const text = await resp.text();
      if (!resp.ok) {
        throw new Error(`IFTTT HTTP ${resp.status}: ${text.slice(0, 120)}`);
      }
      this.callbacks.setNodeStatus(node.id, {
        fill: 'green',
        shape: 'dot',
        text: `sent (${resp.status})`,
      });
      this.callbacks.sendFromNode(node, {
        ...msg,
        statusCode: resp.status,
        event,
        payload: text,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async sendWebhook(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const rawUrl = resolveOpt(node, msg, 'url');
    const parsedUrl = validateExternalUrl(rawUrl);
    const method = resolveOpt(node, msg, 'method', 'POST').toUpperCase();
    const timeout = Math.max(1000, Math.min(60000, resolveNum(node, msg, 'timeout', 10000)));
    const retries = Math.max(0, Math.min(5, Math.floor(resolveNum(node, msg, 'retries', 0))));

    const extraHeaders = safeParseJson<Record<string, string>>(
      msg.headers && typeof msg.headers === 'object' ? msg.headers : resolveOpt(node, msg, 'headers'),
      {},
    );
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...extraHeaders,
    };

    const authType = resolveOpt(node, msg, 'authType', 'none').toLowerCase();
    const authToken = resolveOpt(node, msg, 'authToken');
    if (authType === 'bearer' && authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    } else if (authType === 'apikey' && authToken) {
      const headerName = resolveOpt(node, msg, 'apiKeyHeader', 'x-api-key') || 'x-api-key';
      headers[headerName] = authToken;
    } else if (authType === 'basic' && authToken) {
      headers.Authorization = `Basic ${Buffer.from(authToken, 'utf8').toString('base64')}`;
    }

    const bodyString =
      method === 'GET'
        ? undefined
        : typeof msg.payload === 'string'
        ? msg.payload
        : JSON.stringify(msg.payload ?? {});

    const hmacSecret = resolveOpt(node, msg, 'hmacSecret');
    if (hmacSecret && bodyString !== undefined) {
      const sigHeader = resolveOpt(node, msg, 'signatureHeader', 'x-webhook-signature').toLowerCase();
      const digest = crypto.createHmac('sha256', hmacSecret).update(bodyString, 'utf8').digest('hex');
      headers[sigHeader] = `sha256=${digest}`;
    }

    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      this.callbacks.setNodeStatus(node.id, {
        fill: 'blue',
        shape: 'ring',
        text: attempt > 0 ? `retry ${attempt}...` : 'sending...',
      });
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const resp = await fetch(parsedUrl.toString(), {
          method,
          headers,
          body: bodyString,
          signal: controller.signal,
        });
        const text = await resp.text();
        let parsedBody: unknown = text;
        try {
          parsedBody = JSON.parse(text);
        } catch {
          // keep raw text
        }
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}: ${text.slice(0, 120)}`);
        }
        this.callbacks.setNodeStatus(node.id, {
          fill: 'green',
          shape: 'dot',
          text: `ok (${resp.status})`,
        });
        this.callbacks.sendFromNode(node, {
          ...msg,
          statusCode: resp.status,
          headers: Object.fromEntries(resp.headers.entries()),
          payload: parsedBody,
        });
        return;
      } catch (err) {
        lastErr = err;
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
        }
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }

  async callMcpClient(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const rawUrl = resolveOpt(node, msg, 'serverUrl');
    const parsedUrl = validateExternalUrl(rawUrl);
    const action = resolveOpt(node, msg, 'action', 'tools/list');
    const timeout = Math.max(1000, Math.min(60000, resolveNum(node, msg, 'timeout', 15000)));
    const bearerToken = resolveOpt(node, msg, 'bearerToken');

    let params: Record<string, unknown> = {};
    if (action === 'tools/call') {
      const toolName = resolveOpt(node, msg, 'toolName');
      if (!toolName) throw new Error('Tool Name is required for tools/call');
      const argsRaw =
        msg.payload && typeof msg.payload === 'object' && !Array.isArray(msg.payload)
          ? msg.payload
          : safeParseJson(resolveOpt(node, msg, 'args'), {});
      params = { name: toolName, arguments: argsRaw };
    } else if (action === 'resources/read') {
      const uri = resolveOpt(node, msg, 'resourceUri') || String(msg.uri || '').trim();
      if (!uri) throw new Error('Resource URI is required for resources/read');
      params = { uri };
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;

    this.callbacks.setNodeStatus(node.id, { fill: 'blue', shape: 'ring', text: action });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const resp = await fetch(parsedUrl.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: generateId(),
          method: action,
          params,
        }),
        signal: controller.signal,
      });
      const text = await resp.text();
      if (!resp.ok) {
        throw new Error(`MCP HTTP ${resp.status}: ${text.slice(0, 120)}`);
      }
      const rpc = JSON.parse(text) as { result?: unknown; error?: { message?: string; code?: number } };
      if (rpc.error) {
        throw new Error(`MCP error ${rpc.error.code ?? ''}: ${rpc.error.message || 'Unknown error'}`);
      }
      this.callbacks.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: 'ok' });
      this.callbacks.sendFromNode(node, {
        ...msg,
        method: action,
        payload: rpc.result,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  handleWebhookRequest(req: express.Request & { rawBody?: string }, res: express.Response): void {
    const method = req.method.toUpperCase();
    const reqPath = normalizePath(req.path);
    const match = this.webhooks.find(
      (w) => w.normPath === reqPath && (w.method === 'ALL' || w.method === method),
    );
    if (!match) {
      res.status(404).json({
        error: `No active "webhook in" node matches ${method} /webhook${reqPath}`,
        endpoints: this.getWebhookPaths(),
      });
      return;
    }

    const node = match.node;
    const apiKey = String(node.apiKey || '').trim();
    if (apiKey) {
      const authHeader = String(req.headers.authorization || '');
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const keyHeader = String(req.headers['x-api-key'] || '').trim();
      const supplied = bearer || keyHeader;
      if (!supplied || !timingSafeEqualStr(supplied, apiKey)) {
        this.callbacks.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: '401 bad key' });
        res.status(401).json({ error: 'Unauthorized webhook request' });
        return;
      }
    }

    const secret = String(node.secret || '').trim();
    if (secret) {
      const headerName = String(node.signatureHeader || 'x-webhook-signature').trim().toLowerCase();
      const providedRaw = String(req.headers[headerName] || '').trim();
      const provided = providedRaw.replace(/^sha256=/i, '');
      const bodyStr = req.rawBody ?? (typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));
      const expected = crypto.createHmac('sha256', secret).update(bodyStr, 'utf8').digest('hex');
      if (!provided || !timingSafeEqualStr(provided, expected)) {
        this.callbacks.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: '401 bad HMAC' });
        res.status(401).json({ error: 'Invalid webhook HMAC signature' });
        return;
      }
    }

    const status = Math.max(100, Math.min(599, Number(node.responseStatus) || 200));
    const respBodyRaw = String(node.responseBody || '{"ok":true}');
    const payload = method === 'GET' ? req.query : req.body;

    this.callbacks.setNodeStatus(node.id, {
      fill: 'green',
      shape: 'dot',
      text: `${method} ok`,
    });

    this.callbacks.sendFromNode(node, {
      _msgid: generateId(),
      topic: `webhook${reqPath}`,
      payload,
      headers: req.headers,
      query: req.query,
      webhook: {
        method,
        path: reqPath,
        receivedAt: new Date().toISOString(),
      },
    });

    try {
      res.status(status).json(JSON.parse(respBodyRaw));
    } catch {
      res.status(status).type('text/plain').send(respBodyRaw);
    }
  }

  async handleMcpRequest(req: express.Request, res: express.Response): Promise<void> {
    const reqPath = normalizePath(req.path);
    const server = this.mcpServers.get(reqPath);
    if (!server) {
      res.status(404).json({
        jsonrpc: '2.0',
        error: {
          code: -32004,
          message: `No active "mcp server" mounted at /mcp${reqPath}`,
        },
        available: this.getMcpPaths(),
      });
      return;
    }

    if (server.bearerToken) {
      const auth = String(req.headers.authorization || '');
      const supplied = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (!supplied || !timingSafeEqualStr(supplied, server.bearerToken)) {
        this.callbacks.setNodeStatus(server.node.id, { fill: 'red', shape: 'ring', text: '401 auth' });
        res.status(401).json({
          jsonrpc: '2.0',
          error: { code: -32001, message: 'Unauthorized MCP request' },
        });
        return;
      }
    }

    if (req.method === 'GET') {
      const tools = this.collectServerTools(server);
      res.json({
        name: server.serverName,
        version: server.version,
        protocolVersion: '2025-03-26',
        endpoint: `/mcp${server.normPath}`,
        tools: tools.map((t) => ({ name: t.name, description: t.description })),
        resources: server.resources.map((r) => ({ uri: r.uri, name: r.name })),
        prompts: server.prompts.map((p) => ({ name: p.name, description: p.description })),
      });
      return;
    }

    const body = req.body as {
      jsonrpc?: string;
      id?: string | number | null;
      method?: string;
      params?: Record<string, unknown>;
    };
    const id = body?.id ?? null;
    const method = String(body?.method || '');
    const params = body?.params && typeof body.params === 'object' ? body.params : {};

    try {
      if (method === 'initialize') {
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2025-03-26',
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
            },
            serverInfo: {
              name: server.serverName,
              version: server.version,
            },
            ...(server.instructions ? { instructions: server.instructions } : {}),
          },
        });
        return;
      }

      if (method === 'notifications/initialized') {
        res.status(202).end();
        return;
      }

      if (method === 'ping') {
        res.json({ jsonrpc: '2.0', id, result: {} });
        return;
      }

      if (method === 'tools/list') {
        const tools = this.collectServerTools(server);
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            tools: tools.map((t) => ({
              name: t.name,
              description: t.description,
              inputSchema: t.inputSchema,
            })),
          },
        });
        return;
      }

      if (method === 'tools/call') {
        const toolName = String(params.name || '').trim();
        const args =
          params.arguments && typeof params.arguments === 'object'
            ? (params.arguments as Record<string, unknown>)
            : {};
        if (!toolName) {
          res.status(400).json({
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: 'Missing tool name' },
          });
          return;
        }

        const dynamicTool = this.mcpTools.find(
          (t) => t.serverPath === server.normPath && t.name === toolName,
        );
        const staticTool = server.staticTools.find((t) => t.name === toolName);

        if (!dynamicTool && !staticTool) {
          res.status(404).json({
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Tool "${toolName}" not found` },
          });
          return;
        }

        const targetNode = dynamicTool ? dynamicTool.node : server.node;
        const outcome = await this.dispatchToolToNode(targetNode, toolName, args, server.timeout);
        const textContent =
          typeof outcome.result === 'string'
            ? outcome.result
            : JSON.stringify(outcome.result ?? null, null, 2);

        this.callbacks.setNodeStatus(server.node.id, {
          fill: 'green',
          shape: 'dot',
          text: `tool: ${toolName}`.slice(0, 28),
        });
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: textContent }],
            ...(outcome.isError ? { isError: true } : {}),
          },
        });
        return;
      }

      if (method === 'resources/list') {
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            resources: server.resources.map((r) => ({
              uri: r.uri,
              name: r.name,
              description: r.description,
              mimeType: r.mimeType || 'text/plain',
            })),
          },
        });
        return;
      }

      if (method === 'resources/read') {
        const uri = String(params.uri || '');
        const found = server.resources.find((r) => r.uri === uri);
        if (!found) {
          res.status(404).json({
            jsonrpc: '2.0',
            id,
            error: { code: -32002, message: `Resource "${uri}" not found` },
          });
          return;
        }
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              {
                uri: found.uri,
                mimeType: found.mimeType || 'text/plain',
                text: found.text ?? '',
              },
            ],
          },
        });
        return;
      }

      if (method === 'prompts/list') {
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            prompts: server.prompts.map((p) => ({
              name: p.name,
              description: p.description,
            })),
          },
        });
        return;
      }

      if (method === 'prompts/get') {
        const name = String(params.name || '');
        const found = server.prompts.find((p) => p.name === name);
        if (!found) {
          res.status(404).json({
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: `Prompt "${name}" not found` },
          });
          return;
        }
        const promptArgs =
          params.arguments && typeof params.arguments === 'object'
            ? (params.arguments as Record<string, unknown>)
            : {};
        const rendered = String(found.text || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k) =>
          String(promptArgs[k] ?? ''),
        );
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            description: found.description,
            messages: [{ role: 'user', content: { type: 'text', text: rendered } }],
          },
        });
        return;
      }

      res.status(400).json({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Unsupported MCP method "${method}"` },
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.callbacks.setNodeStatus(server.node.id, {
        fill: 'red',
        shape: 'ring',
        text: errMsg.slice(0, 32),
      });
      res.status(500).json({
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: errMsg },
      });
    }
  }

  private collectServerTools(server: McpServerRegistration) {
    const byName = new Map<
      string,
      { name: string; description: string; inputSchema: Record<string, unknown> }
    >();
    for (const t of server.staticTools) {
      if (t && typeof t.name === 'string' && t.name.trim()) {
        byName.set(t.name.trim(), {
          name: t.name.trim(),
          description: String(t.description || ''),
          inputSchema:
            t.inputSchema && typeof t.inputSchema === 'object'
              ? t.inputSchema
              : { type: 'object', properties: {} },
        });
      }
    }
    for (const t of this.mcpTools) {
      if (t.serverPath === server.normPath) {
        byName.set(t.name, {
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
        });
      }
    }
    return Array.from(byName.values());
  }
}
