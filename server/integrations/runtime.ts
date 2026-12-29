import { createRequire } from 'node:module';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import mssql from 'mssql';
import mysql from 'mysql2/promise';
import nodemailer from 'nodemailer';
import pg from 'pg';
import type express from 'express';
import type { FlowNode, NodeStatus } from '../../src/types/flow.ts';
import { DATA_DIR, NODES_DIR } from '../persistence.ts';
import { generateId } from '../red-utils.ts';
import {
  executeAiAgent,
  executeAiClassify,
  executeAiEmbed,
  executeAiExtract,
  executeAiGenerate,
  executeAiSearch,
} from './ai-tools.ts';
import { AutomationRuntime } from './automation-runtime.ts';
import { executeExcelRead, executeExcelWrite } from './excel.ts';

export interface IntegrationsRuntimeCallbacks {
  sendFromNode: (node: FlowNode, msg: unknown, outputIndex?: number) => void;
  setNodeStatus: (nodeId: string, status: NodeStatus) => void;
  emitError: (node: FlowNode, err: unknown, msg?: Record<string, unknown>) => void;
  isRunning: () => boolean;
  resolveFilePath?: (node: FlowNode, msg: Record<string, unknown>) => string;
}

const BLOCKED_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  '100.100.100.200',
]);

function assertSafeRemoteHost(host: string): void {
  const lower = host.trim().toLowerCase();
  if (!lower) throw new Error('Host / server is required');
  if (BLOCKED_HOSTS.has(lower)) {
    throw new Error(`Blocked host "${host}" (cloud metadata endpoint)`);
  }
}

function resolveOpt(
  node: FlowNode,
  msg: Record<string, unknown>,
  key: string,
  fallback = '',
): string {
  const opts = msg.options && typeof msg.options === 'object' ? (msg.options as Record<string, unknown>) : undefined;
  const raw = opts && opts[key] !== undefined ? opts[key] : msg[key] !== undefined ? msg[key] : node[key];
  if (raw === undefined || raw === null) return fallback;
  return String(raw).trim();
}

function resolveBool(
  node: FlowNode,
  msg: Record<string, unknown>,
  key: string,
  fallback = false,
): boolean {
  const opts = msg.options && typeof msg.options === 'object' ? (msg.options as Record<string, unknown>) : undefined;
  const raw = opts && opts[key] !== undefined ? opts[key] : node[key];
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw === 'boolean') return raw;
  return raw === 'true' || raw === 1 || raw === '1';
}

function resolveNum(
  node: FlowNode,
  msg: Record<string, unknown>,
  key: string,
  fallback?: number,
): number | undefined {
  const opts = msg.options && typeof msg.options === 'object' ? (msg.options as Record<string, unknown>) : undefined;
  const raw = opts && opts[key] !== undefined ? opts[key] : msg[key] !== undefined ? msg[key] : node[key];
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function parseJsonParams(raw: unknown): unknown {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (Array.isArray(raw) || (typeof raw === 'object' && raw !== null)) return raw;
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (!t) return undefined;
    try {
      return JSON.parse(t);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function resolveQuery(node: FlowNode, msg: Record<string, unknown>): string {
  const opts = msg.options && typeof msg.options === 'object' ? (msg.options as Record<string, unknown>) : undefined;
  if (opts && typeof opts.query === 'string' && opts.query.trim()) return opts.query.trim();
  if (typeof msg.topic === 'string' && msg.topic.trim()) return msg.topic.trim();
  if (typeof node.query === 'string' && node.query.trim()) return node.query.trim();
  return '';
}

function resolveSqlitePath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed) throw new Error('SQLite database file path is required');
  if (trimmed === ':memory:') return ':memory:';
  if (path.isAbsolute(trimmed)) return trimmed;
  const resolved = path.resolve(DATA_DIR, trimmed);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Relative SQLite paths must stay inside NodeSyntaX/data/');
  }
  return resolved;
}

function loadOptionalDriver(pkgName: string): unknown {
  const req = createRequire(path.join(NODES_DIR, 'package.json'));
  return req(pkgName);
}

export class IntegrationsRuntime {
  private callbacks: IntegrationsRuntimeCallbacks;
  private timers: Set<ReturnType<typeof setInterval>> = new Set();
  private sqliteCache: Map<string, DatabaseSync> = new Map();
  public automation: AutomationRuntime;

  constructor(callbacks: IntegrationsRuntimeCallbacks) {
    this.callbacks = callbacks;
    this.automation = new AutomationRuntime({
      sendFromNode: (node, msg) => this.callbacks.sendFromNode(node, msg),
      setNodeStatus: (nodeId, status) => this.callbacks.setNodeStatus(nodeId, status),
      emitError: (node, err, msg) => this.callbacks.emitError(node, err, msg),
    });
  }

  handleWebhookRequest(req: express.Request & { rawBody?: string }, res: express.Response): void {
    this.automation.handleWebhookRequest(req, res);
  }

  handleMcpRequest(req: express.Request, res: express.Response): Promise<void> {
    return this.automation.handleMcpRequest(req, res);
  }

  disposeAll(): void {
    this.automation.disposeAll();
    for (const t of this.timers) clearInterval(t);
    this.timers.clear();
    for (const db of this.sqliteCache.values()) {
      try {
        db.close();
      } catch {
        // ignore close errors
      }
    }
    this.sqliteCache.clear();
  }

  private fail(node: FlowNode, msg: Record<string, unknown>, label: string, err: unknown): void {
    const text = err instanceof Error ? err.message : String(err);
    this.callbacks.setNodeStatus(node.id, {
      fill: 'red',
      shape: 'ring',
      text: `${label}: ${text}`.slice(0, 48),
    });
    this.callbacks.emitError(node, err instanceof Error ? err : new Error(text), msg);
  }

  initNode(node: FlowNode): void {
    if (node.type === 'sqlite') {
      const dbPath = String(node.dbPath || '').trim();
      if (!dbPath) {
        this.callbacks.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: 'set db file' });
      } else {
        this.callbacks.setNodeStatus(node.id, { fill: 'grey', shape: 'ring', text: 'ready' });
      }
      return;
    }

    if (node.type === 'mysql' || node.type === 'postgres' || node.type === 'mssql') {
      const host = String(node.host || '').trim();
      if (!host) {
        this.callbacks.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: 'set host' });
      } else {
        this.callbacks.setNodeStatus(node.id, { fill: 'grey', shape: 'ring', text: 'ready' });
      }
      return;
    }

    if (node.type === 'oracle') {
      if (!String(node.connectString || '').trim()) {
        this.callbacks.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: 'set connectString' });
      } else {
        this.callbacks.setNodeStatus(node.id, { fill: 'grey', shape: 'ring', text: 'ready' });
      }
      return;
    }

    if (node.type === 'odbc') {
      if (!String(node.connectionString || '').trim()) {
        this.callbacks.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: 'set conn string' });
      } else {
        this.callbacks.setNodeStatus(node.id, { fill: 'grey', shape: 'ring', text: 'ready' });
      }
      return;
    }

    if (node.type === 'email out') {
      if (!String(node.server || '').trim()) {
        this.callbacks.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: 'set SMTP server' });
      } else {
        this.callbacks.setNodeStatus(node.id, { fill: 'grey', shape: 'ring', text: 'ready' });
      }
      return;
    }

    if (node.type === 'email in') {
      const server = String(node.server || '').trim();
      const user = String(node.user || '').trim();
      if (!server || !user) {
        this.callbacks.setNodeStatus(node.id, {
          fill: 'red',
          shape: 'ring',
          text: !server ? 'set IMAP server' : 'set user',
        });
        return;
      }
      this.callbacks.setNodeStatus(node.id, { fill: 'grey', shape: 'ring', text: 'idle' });
      const repeatSec = Number(node.repeat);
      if (Number.isFinite(repeatSec) && repeatSec >= 5) {
        const timer = setInterval(() => {
          if (this.callbacks.isRunning()) {
            void this.pollImap(node, {});
          }
        }, repeatSec * 1000);
        this.timers.add(timer);
      }
      return;
    }

    if (node.type === 'excel out') {
      const outputMode = String(node.outputMode || 'file').toLowerCase();
      const filename = String(node.filename || '').trim();
      if (outputMode !== 'buffer' && !filename) {
        this.callbacks.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: 'set filename' });
      } else {
        this.callbacks.setNodeStatus(node.id, { fill: 'grey', shape: 'ring', text: 'ready' });
      }
      return;
    }

    if (node.type === 'excel in') {
      const filename = String(node.filename || '').trim();
      if (!filename) {
        this.callbacks.setNodeStatus(node.id, { fill: 'red', shape: 'ring', text: 'set filename' });
      } else {
        this.callbacks.setNodeStatus(node.id, { fill: 'grey', shape: 'ring', text: 'ready' });
      }
      return;
    }

    this.automation.initNode(node);
  }

  async handleMessage(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    try {
      switch (node.type) {
        case 'sqlite':
          await this.runSqlite(node, msg);
          break;
        case 'mysql':
          await this.runMysql(node, msg);
          break;
        case 'postgres':
          await this.runPostgres(node, msg);
          break;
        case 'mssql':
          await this.runMssql(node, msg);
          break;
        case 'oracle':
          await this.runOracle(node, msg);
          break;
        case 'odbc':
          await this.runOdbc(node, msg);
          break;
        case 'email out':
          await this.sendEmail(node, msg);
          break;
        case 'email in':
          await this.pollImap(node, msg);
          break;
        case 'excel out': {
          const resolvedFilename = this.callbacks.resolveFilePath?.(node, msg);
          const { outMsg, statusText } = await executeExcelWrite(node, msg, resolvedFilename);
          this.callbacks.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: statusText });
          this.callbacks.sendFromNode(node, outMsg);
          break;
        }
        case 'excel in': {
          const resolvedFilename = this.callbacks.resolveFilePath?.(node, msg);
          const { outMsg, statusText } = await executeExcelRead(node, msg, resolvedFilename);
          this.callbacks.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: statusText });
          this.callbacks.sendFromNode(node, outMsg);
          break;
        }
        case 'ifttt out':
          await this.automation.sendIfttt(node, msg);
          break;
        case 'webhook out':
          await this.automation.sendWebhook(node, msg);
          break;
        case 'mcp client':
          await this.automation.callMcpClient(node, msg);
          break;
        case 'mcp response':
          this.automation.resolveMcpResponse(node, msg);
          break;
        case 'ai generate': {
          this.callbacks.setNodeStatus(node.id, { fill: 'blue', shape: 'ring', text: 'thinking...' });
          const { outMsg, statusText } = await executeAiGenerate(node, msg);
          this.callbacks.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: statusText });
          this.callbacks.sendFromNode(node, outMsg);
          break;
        }
        case 'ai agent': {
          this.callbacks.setNodeStatus(node.id, { fill: 'blue', shape: 'ring', text: 'running agent...' });
          const { outMsg, statusText } = await executeAiAgent(
            node,
            msg,
            this.automation.getAgentToolBridge(),
          );
          this.callbacks.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: statusText });
          this.callbacks.sendFromNode(node, outMsg);
          break;
        }
        case 'ai classify': {
          this.callbacks.setNodeStatus(node.id, { fill: 'blue', shape: 'ring', text: 'classifying...' });
          const { outMsg, statusText } = await executeAiClassify(node, msg);
          this.callbacks.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: statusText });
          this.callbacks.sendFromNode(node, outMsg);
          break;
        }
        case 'ai extract': {
          this.callbacks.setNodeStatus(node.id, { fill: 'blue', shape: 'ring', text: 'extracting...' });
          const { outMsg, statusText } = await executeAiExtract(node, msg);
          this.callbacks.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: statusText });
          this.callbacks.sendFromNode(node, outMsg);
          break;
        }
        case 'ai search': {
          this.callbacks.setNodeStatus(node.id, { fill: 'blue', shape: 'ring', text: 'searching...' });
          const { outMsg, statusText } = await executeAiSearch(node, msg);
          this.callbacks.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: statusText });
          this.callbacks.sendFromNode(node, outMsg);
          break;
        }
        case 'ai embed': {
          this.callbacks.setNodeStatus(node.id, { fill: 'blue', shape: 'ring', text: 'embedding...' });
          const { outMsg, statusText } = await executeAiEmbed(node, msg);
          this.callbacks.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: statusText });
          this.callbacks.sendFromNode(node, outMsg);
          break;
        }
      }
    } catch (err) {
      this.fail(node, msg, 'error', err);
    }
  }

  private async runSqlite(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const rawPath = resolveOpt(node, msg, 'dbPath');
    const resolvedPath = resolveSqlitePath(rawPath);
    const query = resolveQuery(node, msg);
    if (!query) throw new Error('SQL query is required (set Query or msg.topic)');

    const mode = resolveOpt(node, msg, 'mode', 'all').toLowerCase();
    const paramsRaw =
      Array.isArray(msg.payload) || (typeof msg.payload === 'object' && msg.payload !== null && !('options' in msg))
        ? msg.payload
        : parseJsonParams(resolveOpt(node, msg, 'params'));

    let db = this.sqliteCache.get(resolvedPath);
    if (!db) {
      db = new DatabaseSync(resolvedPath);
      this.sqliteCache.set(resolvedPath, db);
    }

    const stmt = db.prepare(query);
    let result: unknown;
    type SqlVal = string | number | bigint | Uint8Array | null;
    if (Array.isArray(paramsRaw)) {
      const posArgs = paramsRaw as SqlVal[];
      result =
        mode === 'run'
          ? stmt.run(...posArgs)
          : mode === 'get'
          ? (stmt.get(...posArgs) ?? null)
          : stmt.all(...posArgs);
    } else if (paramsRaw && typeof paramsRaw === 'object') {
      const namedArgs = paramsRaw as Record<string, SqlVal>;
      result =
        mode === 'run'
          ? stmt.run(namedArgs)
          : mode === 'get'
          ? (stmt.get(namedArgs) ?? null)
          : stmt.all(namedArgs);
    } else {
      result =
        mode === 'run'
          ? stmt.run()
          : mode === 'get'
          ? (stmt.get() ?? null)
          : stmt.all();
    }

    const count = Array.isArray(result) ? result.length : 1;
    this.callbacks.setNodeStatus(node.id, {
      fill: 'green',
      shape: 'dot',
      text: `ok (${count})`,
    });
    this.callbacks.sendFromNode(node, { ...msg, topic: query, payload: result });
  }

  private async runMysql(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const host = resolveOpt(node, msg, 'host');
    assertSafeRemoteHost(host);
    const port = resolveNum(node, msg, 'port', 3306);
    const database = resolveOpt(node, msg, 'database');
    const user = resolveOpt(node, msg, 'user');
    const password = resolveOpt(node, msg, 'password');
    const timeout = resolveNum(node, msg, 'timeout', 10000);
    const ssl = resolveBool(node, msg, 'ssl', false);
    const query = resolveQuery(node, msg);
    if (!query) throw new Error('SQL query is required (set Query or msg.topic)');
    const params = Array.isArray(msg.payload)
      ? msg.payload
      : parseJsonParams(resolveOpt(node, msg, 'params'));

    this.callbacks.setNodeStatus(node.id, { fill: 'blue', shape: 'ring', text: 'querying...' });
    const conn = await mysql.createConnection({
      host,
      port,
      database: database || undefined,
      user: user || undefined,
      password: password || undefined,
      connectTimeout: timeout,
      ssl: ssl ? {} : undefined,
    });
    try {
      const [rows, fields] = await conn.execute(
        query,
        Array.isArray(params) ? params : undefined,
      );
      const count = Array.isArray(rows) ? rows.length : 1;
      this.callbacks.setNodeStatus(node.id, {
        fill: 'green',
        shape: 'dot',
        text: `ok (${count})`,
      });
      this.callbacks.sendFromNode(node, {
        ...msg,
        topic: query,
        payload: rows,
        fields: Array.isArray(fields) ? fields.map((f) => f.name) : undefined,
      });
    } finally {
      await conn.end().catch(() => {});
    }
  }

  private async runPostgres(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const host = resolveOpt(node, msg, 'host');
    assertSafeRemoteHost(host);
    const port = resolveNum(node, msg, 'port', 5432);
    const database = resolveOpt(node, msg, 'database');
    const user = resolveOpt(node, msg, 'user');
    const password = resolveOpt(node, msg, 'password');
    const timeout = resolveNum(node, msg, 'timeout', 10000);
    const ssl = resolveBool(node, msg, 'ssl', false);
    const rejectUnauthorized = resolveBool(node, msg, 'rejectUnauthorized', true);
    const query = resolveQuery(node, msg);
    if (!query) throw new Error('SQL query is required (set Query or msg.topic)');
    const params = Array.isArray(msg.payload)
      ? msg.payload
      : parseJsonParams(resolveOpt(node, msg, 'params'));

    this.callbacks.setNodeStatus(node.id, { fill: 'blue', shape: 'ring', text: 'querying...' });
    const client = new pg.Client({
      host,
      port,
      database: database || undefined,
      user: user || undefined,
      password: password || undefined,
      connectionTimeoutMillis: timeout,
      ssl: ssl ? { rejectUnauthorized } : undefined,
    });
    await client.connect();
    try {
      const res = await client.query(query, Array.isArray(params) ? params : undefined);
      this.callbacks.setNodeStatus(node.id, {
        fill: 'green',
        shape: 'dot',
        text: `ok (${res.rowCount ?? res.rows.length})`,
      });
      this.callbacks.sendFromNode(node, {
        ...msg,
        topic: query,
        payload: res.rows,
        rowCount: res.rowCount,
        command: res.command,
      });
    } finally {
      await client.end().catch(() => {});
    }
  }

  private async runMssql(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const host = resolveOpt(node, msg, 'host');
    assertSafeRemoteHost(host);
    const port = resolveNum(node, msg, 'port', 1433);
    const database = resolveOpt(node, msg, 'database');
    const user = resolveOpt(node, msg, 'user');
    const password = resolveOpt(node, msg, 'password');
    const encrypt = resolveBool(node, msg, 'encrypt', true);
    const trustServerCertificate = resolveBool(node, msg, 'trustServerCertificate', false);
    const timeout = resolveNum(node, msg, 'timeout', 15000);
    const query = resolveQuery(node, msg);
    if (!query) throw new Error('SQL query is required (set Query or msg.topic)');

    const params =
      msg.payload && typeof msg.payload === 'object' && !Array.isArray(msg.payload)
        ? (msg.payload as Record<string, unknown>)
        : (parseJsonParams(resolveOpt(node, msg, 'params')) as Record<string, unknown> | undefined);

    this.callbacks.setNodeStatus(node.id, { fill: 'blue', shape: 'ring', text: 'querying...' });
    const pool = await new mssql.ConnectionPool({
      server: host,
      port,
      database: database || undefined,
      user: user || undefined,
      password: password || undefined,
      requestTimeout: timeout,
      connectionTimeout: timeout,
      options: {
        encrypt,
        trustServerCertificate,
      },
    }).connect();
    try {
      const request = pool.request();
      if (params && typeof params === 'object' && !Array.isArray(params)) {
        for (const [k, v] of Object.entries(params)) {
          request.input(k, v);
        }
      }
      const res = await request.query(query);
      this.callbacks.setNodeStatus(node.id, {
        fill: 'green',
        shape: 'dot',
        text: `ok (${res.recordset?.length ?? 0})`,
      });
      this.callbacks.sendFromNode(node, {
        ...msg,
        topic: query,
        payload: res.recordset ?? res.rowsAffected,
        recordsets: res.recordsets,
        rowsAffected: res.rowsAffected,
      });
    } finally {
      await pool.close().catch(() => {});
    }
  }

  private async runOracle(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const connectString = resolveOpt(node, msg, 'connectString');
    if (!connectString) throw new Error('Oracle connectString is required');
    const hostPart = connectString.split(':')[0].split('/')[0];
    if (hostPart && BLOCKED_HOSTS.has(hostPart.toLowerCase())) {
      throw new Error(`Blocked host "${hostPart}"`);
    }
    const query = resolveQuery(node, msg);
    if (!query) throw new Error('SQL query is required (set Query or msg.topic)');

    let oracledb: {
      getConnection: (opts: Record<string, unknown>) => Promise<{
        execute: (sql: string, binds: unknown, opts: Record<string, unknown>) => Promise<{ rows?: unknown }>;
        close: () => Promise<void>;
      }>;
      OUT_FORMAT_OBJECT: number;
    };
    try {
      oracledb = loadOptionalDriver('oracledb') as typeof oracledb;
    } catch {
      throw new Error('Install "oracledb" in Packages (NodeSyntaX/nodes) to run Oracle queries');
    }

    const conn = await oracledb.getConnection({
      user: resolveOpt(node, msg, 'user'),
      password: resolveOpt(node, msg, 'password'),
      connectString,
    });
    try {
      const binds =
        Array.isArray(msg.payload) || (typeof msg.payload === 'object' && msg.payload !== null)
          ? msg.payload
          : parseJsonParams(resolveOpt(node, msg, 'params')) ?? [];
      const res = await conn.execute(query, binds, {
        autoCommit: resolveBool(node, msg, 'autoCommit', true),
        outFormat: oracledb.OUT_FORMAT_OBJECT,
      });
      this.callbacks.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: 'ok' });
      this.callbacks.sendFromNode(node, { ...msg, topic: query, payload: res.rows ?? res });
    } finally {
      await conn.close().catch(() => {});
    }
  }

  private async runOdbc(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const connectionString = resolveOpt(node, msg, 'connectionString');
    if (!connectionString) throw new Error('ODBC connectionString is required');
    const query = resolveQuery(node, msg);
    if (!query) throw new Error('SQL query is required (set Query or msg.topic)');

    let odbcMod: {
      connect: (cs: string) => Promise<{
        query: (sql: string, params?: unknown[]) => Promise<unknown>;
        close: () => Promise<void>;
      }>;
    };
    try {
      odbcMod = loadOptionalDriver('odbc') as typeof odbcMod;
    } catch {
      throw new Error('Install "odbc" in Packages (NodeSyntaX/nodes) to run ODBC queries');
    }

    const conn = await odbcMod.connect(connectionString);
    try {
      const params = Array.isArray(msg.payload)
        ? msg.payload
        : parseJsonParams(resolveOpt(node, msg, 'params'));
      const res = await conn.query(query, Array.isArray(params) ? params : undefined);
      this.callbacks.setNodeStatus(node.id, { fill: 'green', shape: 'dot', text: 'ok' });
      this.callbacks.sendFromNode(node, { ...msg, topic: query, payload: res });
    } finally {
      await conn.close().catch(() => {});
    }
  }

  private async sendEmail(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const server = resolveOpt(node, msg, 'server');
    assertSafeRemoteHost(server);
    const port = resolveNum(node, msg, 'port', 587);
    const secure = resolveBool(node, msg, 'secure', port === 465);
    const user = resolveOpt(node, msg, 'user');
    const password = resolveOpt(node, msg, 'password');
    const rejectUnauthorized = resolveBool(node, msg, 'rejectUnauthorized', true);

    const to = resolveOpt(node, msg, 'to');
    if (!to) throw new Error('Recipient "to" address is required (set To or msg.to)');
    const from = resolveOpt(node, msg, 'from') || user;
    if (!from) throw new Error('"from" address or SMTP username is required');

    const cc = resolveOpt(node, msg, 'cc') || undefined;
    const bcc = resolveOpt(node, msg, 'bcc') || undefined;
    const subject =
      (typeof msg.topic === 'string' && msg.topic) ||
      resolveOpt(node, msg, 'subject') ||
      '';
    const rawBody =
      msg.payload !== undefined && msg.payload !== null
        ? typeof msg.payload === 'object'
          ? JSON.stringify(msg.payload, null, 2)
          : String(msg.payload)
        : String(node.body || '');
    const isHtml = resolveBool(node, msg, 'isHtml', false);

    this.callbacks.setNodeStatus(node.id, { fill: 'blue', shape: 'ring', text: 'sending...' });
    const transporter = nodemailer.createTransport({
      host: server,
      port,
      secure,
      auth: user || password ? { user, pass: password } : undefined,
      tls: { rejectUnauthorized },
    });

    const info = await transporter.sendMail({
      from,
      to,
      cc,
      bcc,
      subject,
      ...(isHtml ? { html: rawBody } : { text: rawBody }),
      attachments: Array.isArray(msg.attachments) ? msg.attachments : undefined,
    });

    this.callbacks.setNodeStatus(node.id, {
      fill: 'green',
      shape: 'dot',
      text: `sent`,
    });
    this.callbacks.sendFromNode(node, {
      ...msg,
      payload: {
        messageId: info.messageId,
        accepted: info.accepted,
        rejected: info.rejected,
        response: info.response,
      },
    });
  }

  private async pollImap(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const server = resolveOpt(node, msg, 'server');
    assertSafeRemoteHost(server);
    const port = resolveNum(node, msg, 'port', 993);
    const tls = resolveBool(node, msg, 'tls', true);
    const user = resolveOpt(node, msg, 'user');
    const password = resolveOpt(node, msg, 'password');
    if (!user) throw new Error('IMAP username is required');
    if (!password) throw new Error('IMAP password is required');

    const mailbox = resolveOpt(node, msg, 'mailbox', 'INBOX');
    const fetchMode = resolveOpt(node, msg, 'fetch', 'unseen').toLowerCase();
    const disposition = resolveOpt(node, msg, 'disposition', 'read').toLowerCase();
    const limit = Math.max(1, Math.min(100, resolveNum(node, msg, 'limit', 10) || 10));
    const rejectUnauthorized = resolveBool(node, msg, 'rejectUnauthorized', true);

    this.callbacks.setNodeStatus(node.id, { fill: 'blue', shape: 'ring', text: 'fetching...' });
    const client = new ImapFlow({
      host: server,
      port: port || 993,
      secure: tls,
      auth: { user, pass: password },
      tls: { rejectUnauthorized },
      logger: false,
    });

    try {
      await client.connect();
      const lock = await client.getMailboxLock(mailbox);
      try {
        const searchQuery = fetchMode === 'all' ? { all: true } : { seen: false };
        const uids = await client.search(searchQuery, { uid: true });
        const list = Array.isArray(uids) ? uids.slice(-limit) : [];
        let emitted = 0;

        for (const uid of list) {
          const fetched = await client.fetchOne(uid, { source: true, flags: true }, { uid: true });
          if (!fetched || !('source' in fetched) || !fetched.source) continue;
          const parsed = await simpleParser(fetched.source);
          emitted++;

          this.callbacks.sendFromNode(node, {
            _msgid: generateId(),
            topic: parsed.subject || '',
            from: parsed.from?.text || '',
            to: Array.isArray(parsed.to)
              ? parsed.to.map((a) => a.text).join(', ')
              : parsed.to?.text || '',
            date: parsed.date?.toISOString() || '',
            payload: parsed.text || '',
            html: typeof parsed.html === 'string' ? parsed.html : undefined,
            header: Object.fromEntries(parsed.headers.entries()),
            attachments: (parsed.attachments || []).map((att) => ({
              filename: att.filename,
              contentType: att.contentType,
              size: att.size,
            })),
          });

          if (disposition === 'read') {
            await client.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
          } else if (disposition === 'delete') {
            await client.messageDelete(uid, { uid: true });
          }
        }

        this.callbacks.setNodeStatus(node.id, {
          fill: 'green',
          shape: 'dot',
          text: emitted > 0 ? `got ${emitted}` : 'connected (0)',
        });
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => {});
    }
  }
}
