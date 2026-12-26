import dgram from 'node:dgram';
import net from 'node:net';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { FlowNode, NodeStatus } from '../../src/types/flow.ts';
import { NODES_DIR } from '../persistence.ts';
import { generateId, validateExternalUrl } from '../red-utils.ts';
import { FieldbusManager } from './fieldbus.ts';
import { OpcuaManager } from './opcua.ts';
import { IndustrialServerManager } from './servers.ts';
import {
  buildCanopenSdoFrame,
  buildCipAnsiTagPath,
  buildCipClassPath,
  buildCoapPacket,
  buildEipRegisterSession,
  buildEipSendRRData,
  buildFinsCommand,
  buildFinsTcpHandshake,
  buildModbusPdu,
  buildS7CotpCr,
  buildS7ReadWrite,
  buildS7SetupComm,
  buildSlmp3EFrame,
  crc16Modbus,
  encodeRegisters,
  formatSlcanFrame,
  parseCoapResponse,
  parseEipCipResponse,
  parseFinsResponse,
  parseHexBytes,
  parseModbusPduResponse,
  parseS7Response,
  parseSlcanFrame,
  parseSlmp3EResponse,
  wrapFinsTcp,
  wrapModbusRtu,
  wrapModbusTcp,
} from './protocol-codecs.ts';

export const INDUSTRIAL_NODE_TYPES = new Set<string>([
  'tcp in',
  'tcp out',
  'udp in',
  'udp out',
  'modbus tcp',
  'modbus rtu',
  'slmp',
  'mc protocol',
  'fins',
  's7',
  'ethernet ip',
  'cip',
  'coap',
  'rest api',
  'opcua client',
  'opcua server',
  'canbus',
  'canopen',
  'ethercat',
  'profinet',
  'profibus',
  'modbus tcp server',
  'modbus rtu server',
  'slmp server',
  'mc protocol server',
  'fins server',
  's7 server',
  'ethernet ip server',
  'cip server',
  'coap server',
  'canbus server',
  'canopen server',
  'profinet server',
  'profibus server',
  'ethercat server',
]);

export const INDUSTRIAL_TRIGGER_TYPES = new Set<string>([
  'tcp in',
  'udp in',
  'canbus',
  'canopen',
  'opcua client',
  'opcua server',
  'modbus tcp server',
  'modbus rtu server',
  'slmp server',
  'mc protocol server',
  'fins server',
  's7 server',
  'ethernet ip server',
  'cip server',
  'coap server',
  'canbus server',
  'canopen server',
  'profinet server',
  'profibus server',
  'ethercat server',
]);

const MAX_BUFFER_BYTES = 2 * 1024 * 1024; // 2 MB cap
const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  '100.100.100.200',
  'fd00:ec2::254',
  '[fd00:ec2::254]',
]);

export interface IndustrialRuntimeHooks {
  setStatus: (nodeId: string, status: NodeStatus) => void;
  emitError: (node: FlowNode, err: unknown, msg?: Record<string, unknown>) => void;
  send: (node: FlowNode, output: unknown) => void;
  isRunning: () => boolean;
}

function resolveOpt(msg: Record<string, unknown>, node: FlowNode, key: string): unknown {
  if (msg[key] !== undefined && msg[key] !== '') return msg[key];
  const opts = msg.options;
  if (opts && typeof opts === 'object' && !Array.isArray(opts)) {
    const val = (opts as Record<string, unknown>)[key];
    if (val !== undefined && val !== '') return val;
  }
  return node[key];
}

function resolveBool(msg: Record<string, unknown>, node: FlowNode, key: string, fallback = false): boolean {
  const v = resolveOpt(msg, node, key);
  if (v === undefined || v === null || v === '') return fallback;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.toLowerCase() === 'true' || v === '1';
  return Boolean(v);
}

function resolveNum(msg: Record<string, unknown>, node: FlowNode, key: string, fallback: number): number {
  const v = resolveOpt(msg, node, key);
  if (v === undefined || v === null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clampTimeout(raw: unknown, fallbackMs = 5000): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallbackMs;
  // Support values given in ms (>= 100) or seconds (< 100)
  const ms = num < 100 ? num * 1000 : num;
  return Math.max(250, Math.min(60000, Math.round(ms)));
}

function parsePort(raw: unknown): number {
  const n = Number(String(raw ?? '').trim());
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new Error('Port must be an integer between 1 and 65535');
  }
  return n;
}

export function assertIndustrialHost(rawHost: unknown, rawPort: unknown): { host: string; port: number } {
  const host = String(rawHost ?? '').trim();
  if (!host) throw new Error('Host/IP is required (user-defined)');
  const lowered = host.toLowerCase();
  if (BLOCKED_METADATA_HOSTS.has(lowered)) {
    throw new Error(`Blocked metadata host: ${host}`);
  }
  const port = parsePort(rawPort);
  return { host, port };
}

function loadOptionalDriver(packageNames: string[]): { name: string; mod: Record<string, unknown> } | null {
  const bases = [
    path.join(NODES_DIR, 'package.json'),
    path.join(process.cwd(), 'package.json'),
  ];
  for (const base of bases) {
    try {
      const req = createRequire(base);
      for (const name of packageNames) {
        try {
          const mod = req(name) as Record<string, unknown>;
          return { name, mod };
        } catch {
          // try next candidate
        }
      }
    } catch {
      // package.json unavailable
    }
  }
  return null;
}

function formatPayload(buf: Buffer, mode: string): unknown {
  switch (mode) {
    case 'buffer':
    case 'raw':
      return buf;
    case 'hex':
      return buf.toString('hex').toUpperCase();
    case 'json':
      try {
        return JSON.parse(buf.toString('utf8'));
      } catch {
        return buf.toString('utf8');
      }
    case 'utf8':
    case 'string':
    default:
      return buf.toString('utf8');
  }
}

function toOutBuffer(payload: unknown, encoding: string): Buffer {
  if (Buffer.isBuffer(payload)) return payload;
  if (encoding === 'hex') return parseHexBytes(payload);
  if (typeof payload === 'object' && payload !== null) {
    return Buffer.from(JSON.stringify(payload), 'utf8');
  }
  return Buffer.from(String(payload ?? ''), 'utf8');
}

function readFramedPacket(
  socket: net.Socket,
  expectedLength: (acc: Buffer) => number | null,
  timeoutMs: number,
  idleFallbackMs = 0,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    let idleTimer: NodeJS.Timeout | null = null;

    const cleanup = () => {
      clearTimeout(timer);
      if (idleTimer) clearTimeout(idleTimer);
      socket.removeListener('data', onData);
      socket.removeListener('error', onError);
      socket.removeListener('close', onClose);
    };

    const finish = (err?: Error, data?: Buffer) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (err) reject(err);
      else resolve(data || Buffer.alloc(0));
    };

    const timer = setTimeout(() => {
      if (idleFallbackMs > 0 && total > 0) {
        finish(undefined, Buffer.concat(chunks));
      } else {
        finish(new Error(`Socket read timed out after ${timeoutMs}ms`));
      }
    }, timeoutMs);

    const onData = (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BUFFER_BYTES) {
        finish(new Error('Response exceeded 2 MB safety limit'));
        return;
      }
      chunks.push(chunk);
      const merged = Buffer.concat(chunks);
      const need = expectedLength(merged);
      if (need !== null) {
        if (need > MAX_BUFFER_BYTES) {
          finish(new Error('Declared frame length exceeded 2 MB safety limit'));
          return;
        }
        if (need > 0 && merged.length >= need) {
          finish(undefined, merged.subarray(0, need));
          return;
        }
      }
      if (idleFallbackMs > 0) {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => finish(undefined, Buffer.concat(chunks)), idleFallbackMs);
      }
    };

    const onError = (err: Error) => finish(err);
    const onClose = () => {
      if (total > 0) finish(undefined, Buffer.concat(chunks));
      else finish(new Error('Connection closed before receiving response'));
    };

    socket.on('data', onData);
    socket.on('error', onError);
    socket.on('close', onClose);
  });
}

function connectTcp(host: string, port: number, timeoutMs: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(new Error(`TCP connect timeout (${host}:${port})`));
    }, timeoutMs);

    socket.once('connect', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    });
    socket.connect(port, host);
  });
}

function udpExchange(host: string, port: number, packet: Buffer, timeoutMs: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const sock = dgram.createSocket('udp4');
    let settled = false;
    const done = (err?: Error, data?: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        sock.close();
      } catch {
        // ignore close error
      }
      if (err) reject(err);
      else resolve(data || Buffer.alloc(0));
    };
    const timer = setTimeout(() => done(new Error(`UDP response timeout (${host}:${port})`)), timeoutMs);
    sock.once('error', (err) => done(err));
    sock.once('message', (msg) => done(undefined, msg));
    sock.send(packet, port, host, (err) => {
      if (err) done(err);
    });
  });
}

export class IndustrialRuntime {
  private hooks: IndustrialRuntimeHooks;
  private opcua: OpcuaManager;
  private fieldbus: FieldbusManager;
  private servers: IndustrialServerManager;
  private tcpServers: Map<string, net.Server> = new Map();
  private tcpClients: Map<string, net.Socket> = new Map();
  private udpSockets: Map<string, dgram.Socket> = new Map();
  private txCounter = 1;

  constructor(hooks: IndustrialRuntimeHooks) {
    this.hooks = hooks;
    this.opcua = new OpcuaManager(hooks);
    this.fieldbus = new FieldbusManager(hooks);
    this.servers = new IndustrialServerManager(hooks);
  }

  private nextTx(max = 0xffff): number {
    this.txCounter = (this.txCounter % max) + 1;
    return this.txCounter;
  }

  public disposeAll(): void {
    for (const srv of this.tcpServers.values()) {
      try {
        srv.close();
      } catch {
        // ignore close error
      }
    }
    this.tcpServers.clear();

    for (const sock of this.tcpClients.values()) {
      try {
        sock.removeAllListeners();
        sock.destroy();
      } catch {
        // ignore close error
      }
    }
    this.tcpClients.clear();

    for (const udp of this.udpSockets.values()) {
      try {
        udp.removeAllListeners();
        udp.close();
      } catch {
        // ignore close error
      }
    }
    this.udpSockets.clear();
    this.opcua.disposeAll();
    this.fieldbus.disposeAll();
    this.servers.disposeAll();
  }

  public initNode(node: FlowNode): void {
    switch (node.type) {
      case 'tcp in':
        this.initTcpIn(node);
        return;
      case 'tcp out': {
        const host = String(node.host || '').trim();
        const port = String(node.port || '').trim();
        if (!host || !port) {
          this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set host & port' });
        } else {
          this.hooks.setStatus(node.id, { fill: 'green', shape: 'ring', text: `ready: ${host}:${port}` });
        }
        return;
      }
      case 'udp in':
        this.initUdpIn(node);
        return;
      case 'udp out': {
        const host = String(node.host || '').trim();
        const port = String(node.port || '').trim();
        if (!host || !port) {
          this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set host & port' });
        } else {
          this.hooks.setStatus(node.id, { fill: 'green', shape: 'ring', text: `ready: ${host}:${port}` });
        }
        return;
      }
      case 'modbus tcp':
      case 'slmp':
      case 'mc protocol':
      case 'fins':
      case 's7':
      case 'ethernet ip':
      case 'cip':
      case 'coap': {
        const host = String(node.host || '').trim();
        const port = String(node.port || '').trim();
        if (!host || !port) {
          this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set host & port' });
        } else {
          this.hooks.setStatus(node.id, { fill: 'blue', shape: 'ring', text: `${host}:${port}` });
        }
        return;
      }
      case 'modbus rtu': {
        const transport = String(node.transport || 'rtu-over-tcp');
        if (transport === 'serial') {
          const serialPath = String(node.serialPort || '').trim();
          const drv = loadOptionalDriver(['serialport']);
          if (!serialPath) {
            this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set serial port' });
          } else if (!drv) {
            this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'install serialport' });
          } else {
            this.hooks.setStatus(node.id, { fill: 'blue', shape: 'ring', text: `serial: ${serialPath}` });
          }
        } else {
          const host = String(node.host || '').trim();
          const port = String(node.port || '').trim();
          this.hooks.setStatus(node.id, {
            fill: host && port ? 'blue' : 'yellow',
            shape: 'ring',
            text: host && port ? `${host}:${port}` : 'set host & port',
          });
        }
        return;
      }
      case 'rest api': {
        const base = String(node.baseUrl || node.url || '').trim();
        this.hooks.setStatus(node.id, {
          fill: base ? 'blue' : 'yellow',
          shape: 'ring',
          text: base ? String(node.method || 'GET').toUpperCase() : 'set base URL',
        });
        return;
      }
      case 'canbus':
      case 'canopen': {
        const transport = String(node.transport || 'tcp-slcan');
        if (transport === 'tcp-slcan') {
          const host = String(node.host || '').trim();
          const port = String(node.port || '').trim();
          if (!host || !port) {
            this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set host & port' });
          } else if (node.listen !== false) {
            this.initSlcanListener(node, host, port);
          } else {
            this.hooks.setStatus(node.id, { fill: 'blue', shape: 'ring', text: `slcan: ${host}:${port}` });
          }
        } else {
          const iface = String(node.interface || '').trim();
          const drv = loadOptionalDriver(['socketcan']);
          if (!iface) {
            this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set interface' });
          } else if (!drv) {
            this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'install socketcan' });
          } else {
            this.fieldbus.initSocketCan(node, drv.mod);
          }
        }
        return;
      }
      case 'opcua client': {
        const endpoint = String(node.endpoint || '').trim();
        const action = String(node.action || 'read').toLowerCase();
        const drv = loadOptionalDriver(['node-opcua', 'node-opcua-client']);
        if (!endpoint) {
          this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set opc.tcp:// URL' });
        } else if (!drv) {
          this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'install node-opcua' });
        } else if (action === 'subscribe' && String(node.nodeId || '').trim()) {
          void this.opcua.execClient(node, {}, drv.mod).catch((err) => {
            if (!this.hooks.isRunning()) return;
            this.hooks.setStatus(node.id, {
              fill: 'red',
              shape: 'dot',
              text: err instanceof Error ? err.message.slice(0, 26) : 'sub error',
            });
            this.hooks.emitError(node, err);
          });
        } else {
          this.hooks.setStatus(node.id, { fill: 'blue', shape: 'ring', text: 'driver ready' });
        }
        return;
      }
      case 'opcua server': {
        const port = String(node.port || '').trim();
        const drv = loadOptionalDriver(['node-opcua', 'node-opcua-server']);
        if (!port) {
          this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set port' });
        } else if (!drv) {
          this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'install node-opcua' });
        } else {
          void this.opcua.initServer(node, drv.mod);
        }
        return;
      }
      case 'ethercat': {
        const iface = String(node.interface || '').trim();
        const drv = loadOptionalDriver(['node-ethercat', 'soem']);
        if (!iface) {
          this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set NIC interface' });
        } else if (!drv) {
          this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'install node-ethercat' });
        } else {
          this.hooks.setStatus(node.id, { fill: 'blue', shape: 'ring', text: `ecat: ${iface}` });
        }
        return;
      }
      case 'profinet': {
        const host = String(node.host || '').trim();
        const iface = String(node.interface || '').trim();
        const drv = loadOptionalDriver(['profinet', 'node-profinet']);
        if (!host && !iface) {
          this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set host / interface' });
        } else if (drv) {
          this.hooks.setStatus(node.id, { fill: 'blue', shape: 'ring', text: host || iface });
        } else if (host) {
          this.hooks.setStatus(node.id, { fill: 'blue', shape: 'ring', text: `udp ${host}:34964` });
        } else {
          this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'install node-profinet' });
        }
        return;
      }
      case 'profibus': {
        const serialPort = String(node.serialPort || '').trim();
        const drv = loadOptionalDriver(['profibus', 'serialport']);
        if (!serialPort) {
          this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set serial port' });
        } else if (!drv) {
          this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'install profibus/serialport' });
        } else {
          this.hooks.setStatus(node.id, { fill: 'blue', shape: 'ring', text: `dp: ${serialPort}` });
        }
        return;
      }
      case 'modbus tcp server':
      case 'modbus rtu server':
      case 'slmp server':
      case 'mc protocol server':
      case 'fins server':
      case 's7 server':
      case 'ethernet ip server':
      case 'cip server':
      case 'coap server':
      case 'canbus server':
      case 'canopen server':
      case 'profinet server':
      case 'profibus server':
      case 'ethercat server':
        this.servers.initNode(node);
        return;
    }
  }

  private initTcpIn(node: FlowNode): void {
    const mode = String(node.mode || 'server');
    const outFormat = String(node.datatype || 'utf8');

    if (mode === 'client') {
      let host = '';
      let port = 0;
      try {
        const parsed = assertIndustrialHost(node.host, node.port);
        host = parsed.host;
        port = parsed.port;
      } catch (err) {
        this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: (err as Error).message.slice(0, 26) });
        return;
      }
      const sock = new net.Socket();
      this.tcpClients.set(node.id, sock);
      this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'connecting' });
      sock.on('connect', () => {
        this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `${host}:${port}` });
      });
      sock.on('data', (chunk) => {
        if (!this.hooks.isRunning()) return;
        this.hooks.send(node, {
          _msgid: generateId(),
          payload: formatPayload(chunk, outFormat),
          topic: `${host}:${port}`,
          ip: host,
          port,
        });
      });
      sock.on('error', (err) => {
        this.hooks.emitError(node, err);
      });
      sock.on('close', () => {
        this.hooks.setStatus(node.id, { fill: 'grey', shape: 'ring', text: 'disconnected' });
      });
      sock.connect(port, host);
      return;
    }

    // Server mode
    const rawPort = String(node.port || '').trim();
    if (!rawPort) {
      this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set listen port' });
      return;
    }
    let port: number;
    try {
      port = parsePort(rawPort);
    } catch (err) {
      this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: (err as Error).message.slice(0, 26) });
      return;
    }
    const bindHost = String(node.host || '0.0.0.0').trim() || '0.0.0.0';
    const srv = net.createServer((socket) => {
      socket.on('data', (chunk) => {
        if (!this.hooks.isRunning()) return;
        this.hooks.send(node, {
          _msgid: generateId(),
          payload: formatPayload(chunk, outFormat),
          ip: socket.remoteAddress,
          port: socket.remotePort,
          topic: `${socket.remoteAddress || ''}:${socket.remotePort || ''}`,
        });
      });
      socket.on('error', () => {
        // ignore client disconnect errors
      });
    });
    srv.on('error', (err) => this.hooks.emitError(node, err));
    srv.listen(port, bindHost, () => {
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `listen :${port}` });
    });
    this.tcpServers.set(node.id, srv);
  }

  private initUdpIn(node: FlowNode): void {
    const rawPort = String(node.port || '').trim();
    if (!rawPort) {
      this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set listen port' });
      return;
    }
    let port: number;
    try {
      port = parsePort(rawPort);
    } catch (err) {
      this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: (err as Error).message.slice(0, 26) });
      return;
    }
    const bindAddr = String(node.host || '0.0.0.0').trim() || '0.0.0.0';
    const multicast = String(node.multicast || '').trim();
    const outFormat = String(node.datatype || 'utf8');

    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    sock.on('error', (err) => this.hooks.emitError(node, err));
    sock.on('message', (data, rinfo) => {
      if (!this.hooks.isRunning()) return;
      this.hooks.send(node, {
        _msgid: generateId(),
        payload: formatPayload(data, outFormat),
        ip: rinfo.address,
        port: rinfo.port,
        topic: `${rinfo.address}:${rinfo.port}`,
      });
    });
    sock.bind(port, bindAddr, () => {
      if (multicast) {
        try {
          sock.addMembership(multicast);
        } catch (err) {
          this.hooks.emitError(node, err);
        }
      }
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `udp :${port}` });
    });
    this.udpSockets.set(node.id, sock);
  }

  private initSlcanListener(node: FlowNode, rawHost: string, rawPort: string): void {
    let host = '';
    let port = 0;
    try {
      const parsed = assertIndustrialHost(rawHost, rawPort);
      host = parsed.host;
      port = parsed.port;
    } catch (err) {
      this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: (err as Error).message.slice(0, 26) });
      return;
    }
    const sock = new net.Socket();
    let remainder = '';
    this.tcpClients.set(node.id, sock);
    this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'connecting' });
    sock.on('connect', () => {
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `slcan ${host}:${port}` });
    });
    sock.on('data', (chunk) => {
      if (!this.hooks.isRunning()) return;
      remainder += chunk.toString('ascii');
      if (remainder.length > 65536) remainder = '';
      const lines = remainder.split(/\r?\n|\r/);
      remainder = lines.pop() || '';
      for (const line of lines) {
        const frame = parseSlcanFrame(line);
        if (!frame) continue;
        this.hooks.send(node, {
          _msgid: generateId(),
          payload: {
            id: `0x${frame.id.toString(16).toUpperCase()}`,
            extended: frame.extended,
            data: frame.data.toString('hex').toUpperCase(),
            bytes: Array.from(frame.data),
          },
          topic: `${node.type}/0x${frame.id.toString(16).toUpperCase()}`,
        });
      }
    });
    sock.on('error', (err) => this.hooks.emitError(node, err));
    sock.on('close', () => this.hooks.setStatus(node.id, { fill: 'grey', shape: 'ring', text: 'disconnected' }));
    sock.connect(port, host);
  }

  public async handleMessage(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    switch (node.type) {
      case 'tcp in':
      case 'udp in':
        // Listener-only nodes ignore incoming messages
        return;

      case 'tcp out':
        await this.execTcpOut(node, msg);
        return;

      case 'udp out':
        await this.execUdpOut(node, msg);
        return;

      case 'modbus tcp':
        await this.execModbusTcp(node, msg);
        return;

      case 'modbus rtu':
        await this.execModbusRtu(node, msg);
        return;

      case 'slmp':
      case 'mc protocol':
        await this.execSlmp(node, msg);
        return;

      case 'fins':
        await this.execFins(node, msg);
        return;

      case 's7':
        await this.execS7(node, msg);
        return;

      case 'ethernet ip':
      case 'cip':
        await this.execEipCip(node, msg);
        return;

      case 'coap':
        await this.execCoap(node, msg);
        return;

      case 'rest api':
        await this.execRestApi(node, msg);
        return;

      case 'canbus':
      case 'canopen':
        await this.execCan(node, msg);
        return;

      case 'opcua client': {
        const loaded = loadOptionalDriver(['node-opcua', 'node-opcua-client']);
        if (!loaded) {
          this.execDriverRequired(node, msg, ['node-opcua', 'node-opcua-client'], 'OPC UA Client');
          return;
        }
        await this.opcua.execClient(node, msg, loaded.mod);
        return;
      }

      case 'opcua server': {
        const loaded = loadOptionalDriver(['node-opcua', 'node-opcua-server']);
        if (!loaded) {
          this.execDriverRequired(node, msg, ['node-opcua', 'node-opcua-server'], 'OPC UA Server');
          return;
        }
        await this.opcua.execServer(node, msg, loaded.mod);
        return;
      }

      case 'ethercat': {
        const loaded = loadOptionalDriver(['node-ethercat', 'soem']);
        if (!loaded) {
          this.execDriverRequired(node, msg, ['node-ethercat', 'soem'], 'EtherCAT');
          return;
        }
        await this.fieldbus.execEthercat(node, msg, loaded);
        return;
      }

      case 'profinet': {
        const loaded = loadOptionalDriver(['profinet', 'node-profinet']);
        await this.fieldbus.execProfinet(node, msg, loaded);
        return;
      }

      case 'profibus': {
        const loaded = loadOptionalDriver(['profibus', 'serialport']);
        if (!loaded) {
          this.execDriverRequired(node, msg, ['profibus', 'serialport'], 'PROFIBUS');
          return;
        }
        await this.fieldbus.execProfibus(node, msg, loaded);
        return;
      }

      case 'modbus tcp server':
      case 'modbus rtu server':
      case 'slmp server':
      case 'mc protocol server':
      case 'fins server':
      case 's7 server':
      case 'ethernet ip server':
      case 'cip server':
      case 'coap server':
      case 'canbus server':
      case 'canopen server':
      case 'profinet server':
      case 'profibus server':
      case 'ethercat server':
        await this.servers.handleMessage(node, msg);
        return;
    }
  }

  private execDriverRequired(
    node: FlowNode,
    msg: Record<string, unknown>,
    pkgs: string[],
    label: string,
  ): void {
    const hint = pkgs.join(' or ');
    this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: `install ${pkgs[0]}` });
    this.hooks.emitError(
      node,
      new Error(`${label} requires native/npm package (${hint}) installed in NodeSyntaX/nodes or project node_modules.`),
      msg,
    );
  }

  private async execTcpOut(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const { host, port } = assertIndustrialHost(resolveOpt(msg, node, 'host'), resolveOpt(msg, node, 'port'));
    const timeoutMs = clampTimeout(resolveOpt(msg, node, 'timeout'), 5000);
    const expectReply = resolveBool(msg, node, 'expectReply', false);
    const encoding = String(resolveOpt(msg, node, 'encoding') || 'utf8');
    const datatype = String(resolveOpt(msg, node, 'datatype') || 'utf8');
    const outBuf = toOutBuffer(msg.payload, encoding);
    const sock = await connectTcp(host, port, timeoutMs);
    try {
      await new Promise<void>((resolve, reject) => {
        sock.write(outBuf, (err) => (err ? reject(err) : resolve()));
      });
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `sent ${outBuf.length}B` });
      if (expectReply) {
        const reply = await readFramedPacket(sock, () => null, timeoutMs, 120);
        this.hooks.send(node, {
          ...msg,
          payload: formatPayload(reply, datatype),
          protocol: 'tcp',
          bytesSent: outBuf.length,
          bytesReceived: reply.length,
        });
      }
    } finally {
      sock.destroy();
    }
  }

  private async execUdpOut(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const { host, port } = assertIndustrialHost(resolveOpt(msg, node, 'host'), resolveOpt(msg, node, 'port'));
    const encoding = String(resolveOpt(msg, node, 'encoding') || 'utf8');
    const datatype = String(resolveOpt(msg, node, 'datatype') || 'utf8');
    const broadcast = resolveBool(msg, node, 'broadcast', false);
    const expectReply = resolveBool(msg, node, 'expectReply', false);
    const outBuf = toOutBuffer(msg.payload, encoding);
    if (expectReply) {
      const reply = await udpExchange(host, port, outBuf, clampTimeout(resolveOpt(msg, node, 'timeout'), 5000));
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `rx ${reply.length}B` });
      this.hooks.send(node, {
        ...msg,
        payload: formatPayload(reply, datatype),
        protocol: 'udp',
      });
      return;
    }
    const sock = dgram.createSocket('udp4');
    try {
      if (broadcast) sock.setBroadcast(true);
      await new Promise<void>((resolve, reject) => {
        sock.send(outBuf, port, host, (err) => (err ? reject(err) : resolve()));
      });
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `sent ${outBuf.length}B` });
    } finally {
      sock.close();
    }
  }

  private async execModbusTcp(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const { host, port } = assertIndustrialHost(resolveOpt(msg, node, 'host'), resolveOpt(msg, node, 'port'));
    const unitId = resolveNum(msg, node, 'unitId', 1) & 0xff;
    const fc = resolveNum(msg, node, 'fc', 3);
    const address = resolveNum(msg, node, 'address', 0);
    const quantity = resolveNum(msg, node, 'quantity', 1);
    const dataType = String(resolveOpt(msg, node, 'dataType') || 'uint16');
    const timeoutMs = clampTimeout(resolveOpt(msg, node, 'timeout'), 5000);
    const txId = this.nextTx(0xffff);

    const pdu = buildModbusPdu(fc, address, quantity, msg.payload, dataType);
    const frame = wrapModbusTcp(txId, unitId, pdu);
    this.hooks.setStatus(node.id, { fill: 'blue', shape: 'dot', text: `FC${fc} @${address}` });

    const sock = await connectTcp(host, port, timeoutMs);
    try {
      sock.write(frame);
      const resp = await readFramedPacket(
        sock,
        (acc) => (acc.length >= 6 ? 6 + acc.readUInt16BE(4) : null),
        timeoutMs,
      );
      if (resp.length < 9) throw new Error('Truncated Modbus TCP frame');
      const parsed = parseModbusPduResponse(resp.subarray(7), quantity, dataType);
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `ok FC${fc}` });
      this.hooks.send(node, {
        ...msg,
        payload: parsed,
        protocol: 'modbus-tcp',
        unitId,
        fc,
        address,
        quantity,
      });
    } finally {
      sock.destroy();
    }
  }

  private async execModbusRtu(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const transport = String(resolveOpt(msg, node, 'transport') || 'rtu-over-tcp');
    if (transport === 'serial') {
      const loaded = loadOptionalDriver(['serialport']);
      if (!loaded) {
        this.execDriverRequired(node, msg, ['serialport'], 'Modbus RTU (Serial)');
        return;
      }
      await this.fieldbus.execModbusRtuSerial(node, msg, loaded.mod);
      return;
    }
    const { host, port } = assertIndustrialHost(resolveOpt(msg, node, 'host'), resolveOpt(msg, node, 'port'));
    const unitId = resolveNum(msg, node, 'unitId', 1) & 0xff;
    const fc = resolveNum(msg, node, 'fc', 3);
    const address = resolveNum(msg, node, 'address', 0);
    const quantity = resolveNum(msg, node, 'quantity', 1);
    const dataType = String(resolveOpt(msg, node, 'dataType') || 'uint16');
    const timeoutMs = clampTimeout(resolveOpt(msg, node, 'timeout'), 5000);

    const pdu = buildModbusPdu(fc, address, quantity, msg.payload, dataType);
    const frame = wrapModbusRtu(unitId, pdu);
    this.hooks.setStatus(node.id, { fill: 'blue', shape: 'dot', text: `RTU FC${fc} @${address}` });

    const sock = await connectTcp(host, port, timeoutMs);
    try {
      sock.write(frame);
      const resp = await readFramedPacket(sock, () => null, timeoutMs, 100);
      if (resp.length < 5) throw new Error('Truncated Modbus RTU frame');
      const expectedCrc = crc16Modbus(resp.subarray(0, resp.length - 2));
      const gotCrc = resp.readUInt16LE(resp.length - 2);
      if (expectedCrc !== gotCrc) {
        throw new Error(`Modbus RTU CRC mismatch (expected 0x${expectedCrc.toString(16)}, got 0x${gotCrc.toString(16)})`);
      }
      // Strip unitId (1B) + trailing CRC-16 (2B)
      const parsed = parseModbusPduResponse(resp.subarray(1, resp.length - 2), quantity, dataType);
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `ok FC${fc}` });
      this.hooks.send(node, {
        ...msg,
        payload: parsed,
        protocol: 'modbus-rtu',
        unitId,
        fc,
        address,
      });
    } finally {
      sock.destroy();
    }
  }

  private async execSlmp(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const { host, port } = assertIndustrialHost(resolveOpt(msg, node, 'host'), resolveOpt(msg, node, 'port'));
    const transport = String(resolveOpt(msg, node, 'transport') || 'tcp').toLowerCase();
    const frameType = (String(resolveOpt(msg, node, 'frame') || '3e-bin') === '3e-ascii' ? '3e-ascii' : '3e-bin') as
      | '3e-bin'
      | '3e-ascii';
    const action = (String(resolveOpt(msg, node, 'action') || 'read') === 'write' ? 'write' : 'read') as
      | 'read'
      | 'write';
    const device = String(resolveOpt(msg, node, 'device') || 'D');
    const address = resolveNum(msg, node, 'address', 0);
    const points = resolveNum(msg, node, 'points', 1);
    const dataType = String(resolveOpt(msg, node, 'dataType') || 'uint16');
    const timeoutMs = clampTimeout(resolveOpt(msg, node, 'timeout'), 5000);

    const frame = buildSlmp3EFrame({
      frame: frameType,
      action,
      networkNo: resolveNum(msg, node, 'networkNo', 0),
      pcNo: resolveNum(msg, node, 'pcNo', 0xff),
      ioNo: resolveNum(msg, node, 'ioNo', 0x03ff),
      stationNo: resolveNum(msg, node, 'stationNo', 0),
      device,
      address,
      points,
      value: msg.payload,
      dataType,
    });
    this.hooks.setStatus(node.id, { fill: 'blue', shape: 'dot', text: `${action} ${device}${address}` });

    let resp: Buffer;
    if (transport === 'udp') {
      resp = await udpExchange(host, port, frame, timeoutMs);
    } else {
      const sock = await connectTcp(host, port, timeoutMs);
      try {
        sock.write(frame);
        resp = await readFramedPacket(
          sock,
          (acc) => {
            if (frameType === '3e-ascii') {
              if (acc.length < 18) return null;
              const bodyLen = parseInt(acc.subarray(14, 18).toString('ascii'), 16);
              return Number.isFinite(bodyLen) && bodyLen >= 0 ? 18 + bodyLen : null;
            }
            return acc.length >= 9 ? 9 + acc.readUInt16LE(7) : null;
          },
          timeoutMs,
        );
      } finally {
        sock.destroy();
      }
    }

    const parsed = parseSlmp3EResponse(resp, frameType, device, dataType);
    this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `ok ${device}${address}` });
    this.hooks.send(node, {
      ...msg,
      payload: parsed,
      protocol: node.type,
      device,
      address,
      points,
    });
  }

  private async execFins(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const { host, port } = assertIndustrialHost(resolveOpt(msg, node, 'host'), resolveOpt(msg, node, 'port'));
    const transport = String(resolveOpt(msg, node, 'transport') || 'tcp').toLowerCase();
    const action = (String(resolveOpt(msg, node, 'action') || 'read') === 'write' ? 'write' : 'read') as
      | 'read'
      | 'write';
    const area = String(resolveOpt(msg, node, 'area') || 'DM');
    const address = resolveNum(msg, node, 'address', 0);
    const bitOffset = resolveNum(msg, node, 'bitOffset', 0);
    const points = resolveNum(msg, node, 'points', 1);
    const dataType = String(resolveOpt(msg, node, 'dataType') || 'uint16');
    const timeoutMs = clampTimeout(resolveOpt(msg, node, 'timeout'), 5000);
    const sid = this.nextTx(0xff);
    const dna = resolveNum(msg, node, 'dna', 0);
    const da1 = resolveNum(msg, node, 'da1', 0);
    const da2 = resolveNum(msg, node, 'da2', 0);
    const sna = resolveNum(msg, node, 'sna', 0);
    const sa1 = resolveNum(msg, node, 'sa1', 0);
    const sa2 = resolveNum(msg, node, 'sa2', 0);

    if (transport === 'udp') {
      const cmd = buildFinsCommand({
        action,
        dna,
        da1,
        da2,
        sna,
        sa1: sa1 || 1,
        sa2,
        sid,
        area,
        address,
        bitOffset,
        points,
        value: msg.payload,
        dataType,
      });
      const resp = await udpExchange(host, port, cmd, timeoutMs);
      const parsed = parseFinsResponse(resp, dataType);
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `ok ${area}${address}` });
      this.hooks.send(node, { ...msg, payload: parsed, protocol: 'fins-udp', area, address });
      return;
    }

    const sock = await connectTcp(host, port, timeoutMs);
    try {
      // Step 1: FINS/TCP node address handshake
      sock.write(buildFinsTcpHandshake(sa1));
      const hsResp = await readFramedPacket(sock, (acc) => (acc.length >= 24 ? 24 : null), timeoutMs);
      if (hsResp.length < 24 || hsResp.subarray(0, 4).toString('ascii') !== 'FINS') {
        throw new Error('Invalid FINS/TCP handshake response');
      }
      const hsErr = hsResp.readUInt32BE(12);
      if (hsErr !== 0) {
        throw new Error(`FINS/TCP handshake error 0x${hsErr.toString(16).padStart(8, '0')}`);
      }
      const clientNode = hsResp.readUInt32BE(16) & 0xff;
      const serverNode = hsResp.readUInt32BE(20) & 0xff;

      // Step 2: Send FINS command wrapped in FINS/TCP frame
      const cmd = buildFinsCommand({
        action,
        dna,
        da1: da1 || serverNode,
        da2,
        sna,
        sa1: sa1 || clientNode,
        sa2,
        sid,
        area,
        address,
        bitOffset,
        points,
        value: msg.payload,
        dataType,
      });
      sock.write(wrapFinsTcp(cmd));
      const resp = await readFramedPacket(
        sock,
        (acc) => (acc.length >= 8 ? 8 + acc.readUInt32BE(4) : null),
        timeoutMs,
      );
      if (resp.length < 16) throw new Error('Truncated FINS/TCP frame');
      const parsed = parseFinsResponse(resp.subarray(16), dataType);
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `ok ${area}${address}` });
      this.hooks.send(node, { ...msg, payload: parsed, protocol: 'fins-tcp', area, address });
    } finally {
      sock.destroy();
    }
  }

  private async execS7(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const { host, port } = assertIndustrialHost(resolveOpt(msg, node, 'host'), resolveOpt(msg, node, 'port'));
    const rack = resolveNum(msg, node, 'rack', 0);
    const slot = resolveNum(msg, node, 'slot', 1);
    const action = (String(resolveOpt(msg, node, 'action') || 'read') === 'write' ? 'write' : 'read') as
      | 'read'
      | 'write';
    const area = String(resolveOpt(msg, node, 'area') || 'DB');
    const dbNumber = resolveNum(msg, node, 'dbNumber', 1);
    const byteOffset = resolveNum(msg, node, 'byteOffset', 0);
    const bitOffset = resolveNum(msg, node, 'bitOffset', 0);
    const length = resolveNum(msg, node, 'length', 1);
    const dataType = String(resolveOpt(msg, node, 'dataType') || 'int16');
    const timeoutMs = clampTimeout(resolveOpt(msg, node, 'timeout'), 5000);

    const tpktLen = (acc: Buffer) => (acc.length >= 4 ? acc.readUInt16BE(2) : null);
    const sock = await connectTcp(host, port, timeoutMs);
    try {
      // 1. COTP Connection Request
      sock.write(buildS7CotpCr(rack, slot));
      const cc = await readFramedPacket(sock, tpktLen, timeoutMs);
      if (cc.length < 6 || cc.readUInt8(5) !== 0xd0) {
        throw new Error('S7 COTP connection confirm (CC) rejected');
      }
      // 2. S7 Setup Communication
      sock.write(buildS7SetupComm(this.nextTx(0xffff)));
      const setupResp = await readFramedPacket(sock, tpktLen, timeoutMs);
      if (setupResp.length < 19) {
        throw new Error('Truncated S7 SetupComm response');
      }
      const setupErrClass = setupResp.readUInt8(17);
      const setupErrCode = setupResp.readUInt8(18);
      if (setupErrClass !== 0 || setupErrCode !== 0) {
        throw new Error(`S7 SetupComm error class=0x${setupErrClass.toString(16)} code=0x${setupErrCode.toString(16)}`);
      }
      // 3. Read / Write item
      sock.write(
        buildS7ReadWrite({
          action,
          pduRef: this.nextTx(0xffff),
          area,
          dbNumber,
          byteOffset,
          bitOffset,
          length,
          dataType,
          value: msg.payload,
        }),
      );
      const resp = await readFramedPacket(sock, tpktLen, timeoutMs);
      const parsed = parseS7Response(resp, dataType);
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `ok ${area}${area === 'DB' ? dbNumber : ''}.${byteOffset}` });
      this.hooks.send(node, {
        ...msg,
        payload: parsed,
        protocol: 's7',
        area,
        dbNumber,
        byteOffset,
      });
    } finally {
      sock.destroy();
    }
  }

  private async execEipCip(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const { host, port } = assertIndustrialHost(resolveOpt(msg, node, 'host'), resolveOpt(msg, node, 'port'));
    const action = String(resolveOpt(msg, node, 'action') || 'read');
    const dataType = String(resolveOpt(msg, node, 'dataType') || 'uint16');
    const timeoutMs = clampTimeout(resolveOpt(msg, node, 'timeout'), 5000);

    let cipReq: Buffer;
    const tag = String(resolveOpt(msg, node, 'tag') || '').trim();
    if (node.type === 'ethernet ip' || (tag && (action === 'read' || action === 'write'))) {
      if (!tag) throw new Error('Tag name is required for EtherNet/IP read/write');
      const pathBuf = buildCipAnsiTagPath(tag);
      const pathWords = Math.ceil(pathBuf.length / 2);
      if (action === 'write') {
        const valArr = Array.isArray(msg.payload) ? msg.payload : [msg.payload];
        const valBuf =
          dataType === 'bool'
            ? Buffer.from(
                valArr.map((v) =>
                  v === true || v === 1 || v === '1' || String(v).toLowerCase() === 'true' ? 1 : 0,
                ),
              )
            : encodeRegisters(msg.payload, dataType, true);
        const typeCode =
          dataType === 'float32' ? 0x00ca : dataType === 'int32' || dataType === 'uint32' ? 0x00c4 : dataType === 'bool' ? 0x00c1 : 0x00c3;
        const elemCount = Buffer.alloc(4);
        elemCount.writeUInt16LE(typeCode, 0);
        elemCount.writeUInt16LE(Math.max(1, valArr.length), 2);
        cipReq = Buffer.concat([Buffer.from([0x4d, pathWords]), pathBuf, elemCount, valBuf]);
      } else {
        const elemCount = Buffer.alloc(2);
        elemCount.writeUInt16LE(Math.max(1, resolveNum(msg, node, 'elements', 1)), 0);
        cipReq = Buffer.concat([Buffer.from([0x4c, pathWords]), pathBuf, elemCount]);
      }
    } else {
      // Explicit CIP service / class / instance / attribute
      const service = resolveNum(msg, node, 'service', 0x0e) & 0xff;
      const classId = Math.max(0, Math.trunc(resolveNum(msg, node, 'classId', 1)));
      const instanceId = Math.max(0, Math.trunc(resolveNum(msg, node, 'instanceId', 1)));
      const attrRaw = resolveOpt(msg, node, 'attributeId');
      const attrNum = attrRaw !== undefined && String(attrRaw).trim() !== '' ? Number(attrRaw) : undefined;
      const attrId = attrNum !== undefined && Number.isFinite(attrNum) && attrNum >= 0 ? Math.trunc(attrNum) : undefined;
      const pathBuf = buildCipClassPath(classId, instanceId, attrId);
      const encoding = String(resolveOpt(msg, node, 'encoding') || 'hex');
      const extra = msg.payload !== undefined && action === 'write' ? toOutBuffer(msg.payload, encoding) : Buffer.alloc(0);
      cipReq = Buffer.concat([Buffer.from([service, Math.ceil(pathBuf.length / 2)]), pathBuf, extra]);
    }

    const eipLen = (acc: Buffer) => (acc.length >= 4 ? 24 + acc.readUInt16LE(2) : null);
    const sock = await connectTcp(host, port, timeoutMs);
    try {
      sock.write(buildEipRegisterSession());
      const regResp = await readFramedPacket(sock, eipLen, timeoutMs);
      if (regResp.length < 28) throw new Error('Invalid EtherNet/IP RegisterSession response');
      const regStatus = regResp.readUInt32LE(8);
      if (regStatus !== 0) {
        throw new Error(`EtherNet/IP RegisterSession rejected (status 0x${regStatus.toString(16)})`);
      }
      const sessionHandle = regResp.readUInt32LE(4);
      sock.write(buildEipSendRRData(sessionHandle, cipReq));
      const dataResp = await readFramedPacket(sock, eipLen, timeoutMs);
      const parsed = parseEipCipResponse(dataResp, dataType);
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: tag ? `ok ${tag.slice(0, 18)}` : 'ok CIP' });
      this.hooks.send(node, { ...msg, payload: parsed, protocol: node.type });
    } finally {
      sock.destroy();
    }
  }

  private async execCoap(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const { host, port } = assertIndustrialHost(resolveOpt(msg, node, 'host'), resolveOpt(msg, node, 'port'));
    const method = String(resolveOpt(msg, node, 'method') || 'GET').toUpperCase();
    const resPath = String(resolveOpt(msg, node, 'path') || '/');
    const confirmable = resolveBool(msg, node, 'confirmable', true);
    const timeoutMs = clampTimeout(resolveOpt(msg, node, 'timeout'), 5000);
    const datatype = String(resolveOpt(msg, node, 'datatype') || 'auto');
    const hasBody = method === 'POST' || method === 'PUT';
    const body = hasBody && msg.payload !== undefined ? toOutBuffer(msg.payload, 'utf8') : undefined;
    const contentFormat = hasBody ? resolveNum(msg, node, 'contentFormat', 50) : undefined;

    const pkt = buildCoapPacket({
      method,
      confirmable,
      messageId: this.nextTx(0xffff),
      path: resPath,
      payload: body,
      contentFormat,
    });
    const resp = await udpExchange(host, port, pkt, timeoutMs);
    const parsed = parseCoapResponse(resp);
    let payload: unknown = parsed.payload;
    if (datatype === 'json' || datatype === 'auto') {
      try {
        if (parsed.payload.trim().startsWith('{') || parsed.payload.trim().startsWith('[')) {
          payload = JSON.parse(parsed.payload);
        }
      } catch {
        // leave as string
      }
    }
    this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `${parsed.code} ${method}` });
    this.hooks.send(node, {
      ...msg,
      payload,
      coapCode: parsed.code,
      protocol: 'coap',
    });
  }

  private async execRestApi(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const base = String(resolveOpt(msg, node, 'baseUrl') || node.url || '').trim();
    const endpoint = String(resolveOpt(msg, node, 'path') || '').trim();
    const fullRaw =
      typeof msg.url === 'string' && msg.url.trim()
        ? msg.url.trim()
        : endpoint
        ? `${base.replace(/\/+$/, '')}/${endpoint.replace(/^\/+/, '')}`
        : base;
    if (!fullRaw) throw new Error('REST API URL is required (user-defined)');
    const parsedUrl = validateExternalUrl(fullRaw);
    const method = String(resolveOpt(msg, node, 'method') || 'GET').toUpperCase();
    const timeoutMs = clampTimeout(resolveOpt(msg, node, 'timeout'), 10000);
    const ret = String(resolveOpt(msg, node, 'ret') || 'json');

    const headers: Record<string, string> = {};
    if (node.headers && typeof node.headers === 'string' && node.headers.trim()) {
      try {
        const parsed = JSON.parse(node.headers);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [k, v] of Object.entries(parsed)) headers[k] = String(v);
        }
      } catch {
        throw new Error('Invalid JSON in REST API Headers field');
      }
    }
    if (msg.headers && typeof msg.headers === 'object' && !Array.isArray(msg.headers)) {
      for (const [k, v] of Object.entries(msg.headers as Record<string, unknown>)) {
        headers[k] = String(v);
      }
    }

    const authType = String(resolveOpt(msg, node, 'authType') || 'none');
    const authToken = String(resolveOpt(msg, node, 'authToken') || '').trim();
    const authUser = String(resolveOpt(msg, node, 'authUser') || '').trim();
    const authPass = String(resolveOpt(msg, node, 'authPass') || '');
    const apiKeyHeader = String(resolveOpt(msg, node, 'apiKeyHeader') || 'X-API-Key').trim();
    if (authType === 'bearer' && authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    } else if (authType === 'basic' && authUser) {
      const creds = Buffer.from(`${authUser}:${authPass}`).toString('base64');
      headers.Authorization = `Basic ${creds}`;
    } else if (authType === 'apikey' && apiKeyHeader && authToken) {
      headers[apiKeyHeader] = authToken;
    }

    const init: RequestInit = {
      method,
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    };
    if (!['GET', 'HEAD'].includes(method) && msg.payload !== undefined) {
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = String(resolveOpt(msg, node, 'contentType') || 'application/json');
      }
      init.body =
        typeof msg.payload === 'string' || Buffer.isBuffer(msg.payload)
          ? (msg.payload as BodyInit)
          : JSON.stringify(msg.payload);
    }

    this.hooks.setStatus(node.id, { fill: 'blue', shape: 'dot', text: method });
    const res = await fetch(parsedUrl.toString(), init);
    const lenHeader = Number(res.headers.get('content-length') || 0);
    if (lenHeader > MAX_BUFFER_BYTES) throw new Error('REST response exceeded 2 MB safety limit');
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_BUFFER_BYTES) {
      throw new Error('REST response exceeded 2 MB safety limit');
    }
    let payload: unknown = text;
    if (ret === 'json' && text.trim()) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }
    }
    const respHeaders: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      respHeaders[k] = v;
    });
    this.hooks.setStatus(node.id, {
      fill: res.ok ? 'green' : 'yellow',
      shape: 'dot',
      text: `${res.status} ${method}`,
    });
    this.hooks.send(node, {
      ...msg,
      payload,
      statusCode: res.status,
      headers: respHeaders,
      protocol: 'rest-api',
    });
  }

  private async execCan(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    const transport = String(resolveOpt(msg, node, 'transport') || 'tcp-slcan');
    if (transport === 'socketcan') {
      const loaded = loadOptionalDriver(['socketcan']);
      if (!loaded) {
        this.execDriverRequired(node, msg, ['socketcan'], node.type === 'canopen' ? 'CANopen' : 'CANbus');
        return;
      }
      this.fieldbus.execSocketCan(node, msg, loaded.mod);
      return;
    }
    const { host, port } = assertIndustrialHost(resolveOpt(msg, node, 'host'), resolveOpt(msg, node, 'port'));
    const timeoutMs = clampTimeout(resolveOpt(msg, node, 'timeout'), 5000);
    let canId: number;
    let data: Buffer;
    let extended = resolveBool(msg, node, 'extended', false);

    if (node.type === 'canopen') {
      const nodeId = Math.max(1, Math.min(127, Math.trunc(resolveNum(msg, node, 'nodeId', 1))));
      const action = (String(resolveOpt(msg, node, 'action') || 'read') === 'write' ? 'write' : 'read') as
        | 'read'
        | 'write';
      const index = parseInt(String(resolveOpt(msg, node, 'index') ?? '1000').replace(/^0x/i, ''), 16);
      if (!Number.isFinite(index) || index < 0 || index > 0xffff) {
        throw new Error('CANopen Object Index must be a valid hex value (0x0000–0xFFFF).');
      }
      const subindex = resolveNum(msg, node, 'subindex', 0);
      const dataType = String(resolveOpt(msg, node, 'dataType') || 'uint32');
      const sdo = buildCanopenSdoFrame({
        nodeId,
        action,
        index,
        subindex,
        dataType,
        value: msg.payload,
      });
      canId = sdo.cobId;
      data = sdo.data;
      extended = false;
    } else {
      const rawId = String(resolveOpt(msg, node, 'canId') ?? '').trim();
      if (!rawId) throw new Error('CAN Frame ID (hex, e.g. 123) is required');
      canId = parseInt(rawId.replace(/^0x/i, ''), 16);
      const maxId = extended ? 0x1fffffff : 0x7ff;
      if (!Number.isFinite(canId) || canId < 0 || canId > maxId) {
        throw new Error(`Invalid CAN Frame ID "${rawId}" (expected 0x0–0x${maxId.toString(16).toUpperCase()}).`);
      }
      data = parseHexBytes(msg.payload);
    }

    const line = formatSlcanFrame(canId, data, extended);
    const sock = await connectTcp(host, port, timeoutMs);
    try {
      await new Promise<void>((resolve, reject) => {
        sock.write(line, 'ascii', (err) => (err ? reject(err) : resolve()));
      });
      this.hooks.setStatus(node.id, {
        fill: 'green',
        shape: 'dot',
        text: `tx 0x${canId.toString(16).toUpperCase()}`,
      });
      this.hooks.send(node, {
        ...msg,
        payload: {
          frame: line.trim(),
          id: `0x${canId.toString(16).toUpperCase()}`,
          data: data.toString('hex').toUpperCase(),
        },
        protocol: node.type,
      });
    } finally {
      sock.destroy();
    }
  }
}
