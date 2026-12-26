import dgram from 'node:dgram';
import type { FlowNode, NodeStatus } from '../../src/types/flow.ts';
import {
  buildCanopenSdoFrame,
  buildModbusPdu,
  parseHexBytes,
  parseModbusPduResponse,
  wrapModbusRtu,
} from './protocol-codecs.ts';

export interface FieldbusHooks {
  setStatus: (nodeId: string, status: NodeStatus) => void;
  emitError: (node: FlowNode, err: unknown, msg?: Record<string, unknown>) => void;
  send: (node: FlowNode, output: unknown) => void;
  isRunning: () => boolean;
}

interface SerialPortInstance {
  write: (data: Buffer, cb?: (err?: Error | null) => void) => void;
  on: (event: string, listener: (...args: unknown[]) => void) => void;
  off?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
  close: (cb?: (err?: Error | null) => void) => void;
  isOpen?: boolean;
}

type SerialPortCtor = new (
  opts: Record<string, unknown>,
  cb?: (err?: Error | null) => void,
) => SerialPortInstance;

interface SocketCanChannel {
  addListener: (event: string, cb: (msg: { id: number; data: Buffer; ext?: boolean; rtr?: boolean }) => void) => void;
  send: (msg: { id: number; data: Buffer; ext?: boolean }) => void;
  start: () => void;
  stop: () => void;
}

interface EthercatHandle {
  close?: () => void | Promise<void>;
  stop?: () => void | Promise<void>;
  read?: (slave: number, offset: number, length: number) => Buffer | Uint8Array | Promise<Buffer | Uint8Array>;
  write?: (slave: number, offset: number, data: Buffer) => void | Promise<void>;
  readPDO?: (slave: number, offset: number, length: number) => Buffer | Uint8Array | Promise<Buffer | Uint8Array>;
  writePDO?: (slave: number, offset: number, data: Buffer) => void | Promise<void>;
  sendProcessData?: () => number | Promise<number>;
  receiveProcessData?: (timeoutUs?: number) => number | Promise<number>;
  getInput?: (slave: number) => Buffer | Uint8Array;
  setOutput?: (slave: number, data: Buffer) => void;
}

function resolveSerialPortCtor(mod: Record<string, unknown>): SerialPortCtor | null {
  if (typeof mod.SerialPort === 'function') return mod.SerialPort as SerialPortCtor;
  if (typeof mod.default === 'function') return mod.default as SerialPortCtor;
  if (typeof mod === 'function') return mod as unknown as SerialPortCtor;
  return null;
}

function resolveOpt(msg: Record<string, unknown>, node: FlowNode, key: string): unknown {
  if (msg[key] !== undefined && msg[key] !== '') return msg[key];
  const opts = msg.options;
  if (opts && typeof opts === 'object' && !Array.isArray(opts)) {
    const v = (opts as Record<string, unknown>)[key];
    if (v !== undefined && v !== '') return v;
  }
  return node[key];
}

function resolveNum(msg: Record<string, unknown>, node: FlowNode, key: string, fallback: number): number {
  const v = Number(resolveOpt(msg, node, key));
  return Number.isFinite(v) ? v : fallback;
}

function resolveBool(msg: Record<string, unknown>, node: FlowNode, key: string, fallback = false): boolean {
  const v = resolveOpt(msg, node, key);
  if (v === undefined || v === null || v === '') return fallback;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.toLowerCase() === 'true' || v === '1';
  return Boolean(v);
}

const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  '100.100.100.200',
  'fd00:ec2::254',
  '[fd00:ec2::254]',
]);

function clampTimeout(raw: unknown, fallback = 5000): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  // Support values given in ms (>= 100) or seconds (< 100)
  const ms = n < 100 ? n * 1000 : n;
  return Math.max(250, Math.min(60000, Math.round(ms)));
}

function computeCrc16Modbus(buf: Buffer): number {
  let crc = 0xffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let b = 0; b < 8; b++) {
      if ((crc & 1) !== 0) crc = (crc >> 1) ^ 0xa001;
      else crc >>= 1;
    }
  }
  return crc & 0xffff;
}

function buildProfibusSd2Frame(da: number, sa: number, fc: number, data: Buffer): Buffer {
  // PROFIBUS DP SD2: 0x68 | LE | LEr | 0x68 | DA | SA | FC | [DATA...] | FCS | 0x16
  const le = 3 + data.length;
  const header = Buffer.from([0x68, le & 0xff, le & 0xff, 0x68]);
  const body = Buffer.concat([Buffer.from([da & 0x7f, sa & 0x7f, fc & 0xff]), data]);
  let fcs = 0;
  for (let i = 0; i < body.length; i++) fcs = (fcs + body[i]) & 0xff;
  return Buffer.concat([header, body, Buffer.from([fcs, 0x16])]);
}

function parseProfibusFrame(buf: Buffer): { valid: boolean; type: string; da?: number; sa?: number; fc?: number; data: Buffer } {
  // Scan past occasional RS-485 TX/RX turnaround noise bytes (e.g. 0xFF / 0x00)
  let start = 0;
  while (start < buf.length && buf[start] !== 0x68 && buf[start] !== 0x10 && buf[start] !== 0xe5) {
    start++;
  }
  const view = start > 0 && start < buf.length ? buf.subarray(start) : buf;
  if (view.length === 1 && view[0] === 0xe5) {
    return { valid: true, type: 'SC', data: Buffer.alloc(0) };
  }
  if (view.length >= 6 && view[0] === 0x10 && view[5] === 0x16) {
    const fcs = (view[1] + view[2] + view[3]) & 0xff;
    return { valid: view[4] === fcs, type: 'SD1', da: view[1], sa: view[2], fc: view[3], data: Buffer.alloc(0) };
  }
  if (view.length >= 9 && view[0] === 0x68 && view[3] === 0x68) {
    const le = view[1];
    const ler = view[2];
    const endIdx = 4 + le + 1;
    if (le !== ler || le < 3 || endIdx >= view.length || view[endIdx] !== 0x16) {
      return { valid: false, type: 'SD2', data: view };
    }
    const body = view.subarray(4, 4 + le);
    let fcs = 0;
    for (let i = 0; i < body.length; i++) fcs = (fcs + body[i]) & 0xff;
    const expectedFcs = view[4 + le];
    return {
      valid: expectedFcs === fcs,
      type: 'SD2',
      da: body[0],
      sa: body[1],
      fc: body[2],
      data: body.subarray(3),
    };
  }
  return { valid: false, type: 'RAW', data: buf };
}

function buildProfinetPacket(action: string, slot: number, subslot: number, payload: Buffer): Buffer {
  // Compact PROFINET IO acyclic read/write DCE/RPC framing (UDP port 34964)
  if (action === 'write' && payload.length > 0) return payload;
  const buf = Buffer.alloc(24);
  buf.writeUInt8(0x04, 0); // RPC version
  buf.writeUInt8(0x00, 1); // Packet type: request
  buf.writeUInt16BE(0x0001, 2); // Flags / encoding
  buf.writeUInt32BE(0x00000001, 4); // Seq
  buf.writeUInt8(action === 'write' ? 0x03 : 0x02, 8); // opnum: read=2, write=3
  buf.writeUInt16BE(slot & 0xffff, 16);
  buf.writeUInt16BE(subslot & 0xffff, 18);
  buf.writeUInt16BE(0x8000, 20); // Record index (0x8000 = ExpectedIdentificationData)
  buf.writeUInt16BE(payload.length & 0xffff, 22);
  return payload.length > 0 ? Buffer.concat([buf, payload]) : buf;
}

async function openSerialAndExchange(
  SerialPort: SerialPortCtor,
  opts: {
    path: string;
    baudRate: number;
    dataBits?: number;
    stopBits?: number;
    parity?: string;
  },
  frame: Buffer,
  timeoutMs: number,
  idleGapMs?: number,
): Promise<Buffer> {
  const effectiveIdleMs = idleGapMs ?? Math.max(45, Math.ceil(45000 / Math.max(300, opts.baudRate)));
  const port = await new Promise<SerialPortInstance>((resolve, reject) => {
    let settled = false;
    const sp = new SerialPort(
      {
        path: opts.path,
        baudRate: opts.baudRate,
        dataBits: opts.dataBits ?? 8,
        stopBits: opts.stopBits ?? 1,
        parity: opts.parity ?? 'none',
        autoOpen: true,
      },
      (err?: Error | null) => {
        if (settled) return;
        settled = true;
        if (err) reject(err);
        else resolve(sp);
      },
    );
    sp.on('error', (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(err instanceof Error ? err : new Error(String(err)));
    });
  });

  try {
    return await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      let done = false;
      let idleTimer: NodeJS.Timeout | null = null;
      const totalTimer = setTimeout(() => {
        finish(chunks.length > 0 ? undefined : new Error(`Serial response timeout (${opts.path})`));
      }, timeoutMs);

      const finish = (err?: Error) => {
        if (done) return;
        done = true;
        clearTimeout(totalTimer);
        if (idleTimer) clearTimeout(idleTimer);
        if (err) reject(err);
        else resolve(Buffer.concat(chunks));
      };

      port.on('data', (chunk: unknown) => {
        if (Buffer.isBuffer(chunk)) chunks.push(chunk);
        else if (chunk instanceof Uint8Array) chunks.push(Buffer.from(chunk));
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => finish(), effectiveIdleMs);
      });

      port.on('close', () => {
        if (chunks.length > 0) finish();
        else finish(new Error(`Serial port closed before response (${opts.path})`));
      });

      port.on('error', (err: unknown) => {
        finish(err instanceof Error ? err : new Error(String(err)));
      });

      port.write(frame, (err?: Error | null) => {
        if (err) finish(err);
      });
    });
  } finally {
    await new Promise<void>((resolve) => {
      let closed = false;
      const done = () => {
        if (closed) return;
        closed = true;
        clearTimeout(closeTimer);
        resolve();
      };
      const closeTimer = setTimeout(done, 1000);
      try {
        port.close(done);
      } catch {
        done();
      }
    });
  }
}

export class FieldbusManager {
  private hooks: FieldbusHooks;
  private canChannels: Map<string, { iface: string; ch: SocketCanChannel }> = new Map();
  private ethercatMasters: Map<string, EthercatHandle> = new Map();

  constructor(hooks: FieldbusHooks) {
    this.hooks = hooks;
  }

  public disposeAll(): void {
    for (const entry of this.canChannels.values()) {
      try {
        entry.ch.stop();
      } catch {
        // ignore stop error
      }
    }
    this.canChannels.clear();

    for (const master of this.ethercatMasters.values()) {
      try {
        if (typeof master.close === 'function') void Promise.resolve(master.close()).catch(() => {});
        else if (typeof master.stop === 'function') void Promise.resolve(master.stop()).catch(() => {});
      } catch {
        // ignore close error
      }
    }
    this.ethercatMasters.clear();
  }

  public async execModbusRtuSerial(
    node: FlowNode,
    msg: Record<string, unknown>,
    mod: Record<string, unknown>,
  ): Promise<void> {
    const SerialPort = resolveSerialPortCtor(mod);
    if (!SerialPort) {
      throw new Error('Loaded "serialport" package does not export SerialPort constructor.');
    }
    const serialPath = String(resolveOpt(msg, node, 'serialPort') || '').trim();
    if (!serialPath) throw new Error('Serial port path (e.g. COM3 or /dev/ttyUSB0) is required.');
    const baudRate = resolveNum(msg, node, 'baudRate', 9600);
    if (!Number.isFinite(baudRate) || baudRate <= 0) {
      throw new Error('Serial baud rate must be a positive number.');
    }
    const dataBits = resolveNum(msg, node, 'dataBits', 8);
    const stopBits = resolveNum(msg, node, 'stopBits', 1);
    const parity = String(resolveOpt(msg, node, 'parity') || 'none');
    const rawUnitId = resolveNum(msg, node, 'unitId', 1);
    const unitId = Math.max(0, Math.min(247, Math.trunc(rawUnitId)));
    const fc = resolveNum(msg, node, 'fc', 3);
    const address = resolveNum(msg, node, 'address', 0);
    const quantity = resolveNum(msg, node, 'quantity', 1);
    const dataType = String(resolveOpt(msg, node, 'dataType') || 'uint16');
    const timeoutMs = clampTimeout(resolveOpt(msg, node, 'timeout'), 5000);

    const pdu = buildModbusPdu(fc, address, quantity, msg.payload, dataType);
    const frame = wrapModbusRtu(unitId, pdu);
    this.hooks.setStatus(node.id, { fill: 'blue', shape: 'dot', text: `RTU FC${fc} @${address}` });

    const resp = await openSerialAndExchange(
      SerialPort,
      { path: serialPath, baudRate, dataBits, stopBits, parity },
      frame,
      timeoutMs,
    );
    if (resp.length < 5) throw new Error(`Truncated Modbus RTU frame (${resp.length}B) from ${serialPath}`);
    const body = resp.subarray(0, resp.length - 2);
    const expectedCrc = computeCrc16Modbus(body);
    const gotCrc = resp.readUInt16LE(resp.length - 2);
    if (expectedCrc !== gotCrc) {
      throw new Error(`Modbus RTU CRC mismatch (expected 0x${expectedCrc.toString(16)}, got 0x${gotCrc.toString(16)})`);
    }
    const parsed = parseModbusPduResponse(resp.subarray(1, resp.length - 2), quantity, dataType);
    this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `ok FC${fc} ${serialPath}` });
    this.hooks.send(node, {
      ...msg,
      payload: parsed,
      protocol: 'modbus-rtu',
      transport: 'serial',
      serialPort: serialPath,
      unitId,
      fc,
      address,
    });
  }

  public initSocketCan(node: FlowNode, mod: Record<string, unknown>): void {
    const iface = String(node.interface || '').trim();
    if (!iface) {
      this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set interface' });
      return;
    }
    const createRawChannel = mod.createRawChannel as
      | ((name: string, timestamps?: boolean) => SocketCanChannel)
      | undefined;
    if (typeof createRawChannel !== 'function') {
      this.hooks.setStatus(node.id, { fill: 'red', shape: 'dot', text: 'invalid socketcan' });
      return;
    }

    try {
      const ch = createRawChannel(iface, true);
      ch.addListener('onMessage', (frame) => {
        if (!this.hooks.isRunning()) return;
        const idHex = `0x${(frame.id >>> 0).toString(16).toUpperCase()}`;
        this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `rx ${idHex}` });
        this.hooks.send(node, {
          topic: idHex,
          id: idHex,
          rawId: frame.id,
          data: Buffer.isBuffer(frame.data) ? frame.data.toString('hex').toUpperCase() : '',
          ext: Boolean(frame.ext),
          rtr: Boolean(frame.rtr),
          interface: iface,
          protocol: node.type,
        });
      });
      ch.start();
      this.canChannels.set(node.id, { iface, ch });
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `can: ${iface}` });
    } catch (err) {
      this.hooks.setStatus(node.id, {
        fill: 'red',
        shape: 'dot',
        text: err instanceof Error ? err.message.slice(0, 26) : 'can error',
      });
      this.hooks.emitError(node, err);
    }
  }

  public execSocketCan(node: FlowNode, msg: Record<string, unknown>, mod: Record<string, unknown>): void {
    const iface = String(resolveOpt(msg, node, 'interface') || '').trim();
    if (!iface) throw new Error('SocketCAN interface (e.g. can0) is required.');
    const createRawChannel = mod.createRawChannel as
      | ((name: string, timestamps?: boolean) => SocketCanChannel)
      | undefined;
    if (typeof createRawChannel !== 'function') {
      throw new Error('Loaded "socketcan" module does not export createRawChannel.');
    }

    let entry = this.canChannels.get(node.id);
    if (!entry || entry.iface !== iface) {
      if (entry) {
        try {
          entry.ch.stop();
        } catch {
          // ignore stop error
        }
      }
      const ch = createRawChannel(iface, true);
      ch.start();
      entry = { iface, ch };
      this.canChannels.set(node.id, entry);
    }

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
      const sdo = buildCanopenSdoFrame({ nodeId, action, index, subindex, dataType, value: msg.payload });
      canId = sdo.cobId;
      data = sdo.data;
      extended = false;
    } else {
      const rawId = String(resolveOpt(msg, node, 'canId') ?? '').trim();
      if (!rawId) throw new Error('CAN Frame ID (hex, e.g. 123) is required.');
      canId = parseInt(rawId.replace(/^0x/i, ''), 16);
      const maxId = extended ? 0x1fffffff : 0x7ff;
      if (!Number.isFinite(canId) || canId < 0 || canId > maxId) {
        throw new Error(`Invalid CAN Frame ID "${rawId}" (expected 0x0–0x${maxId.toString(16).toUpperCase()}).`);
      }
      data = parseHexBytes(msg.payload);
    }

    entry.ch.send({ id: canId, data, ext: extended });
    const idHex = `0x${canId.toString(16).toUpperCase()}`;
    this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `tx ${idHex}` });
    this.hooks.send(node, {
      ...msg,
      payload: {
        id: idHex,
        data: data.toString('hex').toUpperCase(),
        interface: iface,
        ext: extended,
      },
      protocol: node.type,
    });
  }

  public async execProfibus(
    node: FlowNode,
    msg: Record<string, unknown>,
    loaded: { name: string; mod: Record<string, unknown> },
  ): Promise<void> {
    const serialPort = String(resolveOpt(msg, node, 'serialPort') || '').trim();
    if (!serialPort) throw new Error('PROFIBUS RS-485 serial port (e.g. COM4 or /dev/ttyS0) is required.');
    const baudRate = resolveNum(msg, node, 'baudRate', 19200);
    if (!Number.isFinite(baudRate) || baudRate <= 0) {
      throw new Error('PROFIBUS baud rate must be a positive number.');
    }
    const rawAddr = Math.trunc(resolveNum(msg, node, 'stationAddress', 2));
    if (rawAddr < 0 || rawAddr > 126) {
      throw new Error(`PROFIBUS station address must be between 0 and 126 (got ${rawAddr}).`);
    }
    const stationAddress = rawAddr;
    const action = String(resolveOpt(msg, node, 'action') || 'read').toLowerCase();
    const slot = resolveNum(msg, node, 'slot', 0);
    const length = resolveNum(msg, node, 'length', 2);
    const timeoutMs = clampTimeout(resolveOpt(msg, node, 'timeout'), 5000);

    // If a dedicated profibus library exposes a read/write API, invoke it directly
    if (loaded.name === 'profibus') {
      const fn = action === 'write' ? loaded.mod.write : loaded.mod.read;
      if (typeof fn === 'function') {
        const result = await Promise.resolve(
          (fn as (opts: Record<string, unknown>) => unknown)({
            serialPort,
            baudRate,
            stationAddress,
            slot,
            length,
            data: msg.payload,
          }),
        );
        this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `dp @${stationAddress}` });
        this.hooks.send(node, {
          ...msg,
          payload: result,
          stationAddress,
          slot,
          length,
          protocol: 'profibus',
        });
        return;
      }
    }

    const SerialPort = resolveSerialPortCtor(loaded.mod);
    if (!SerialPort) {
      throw new Error(`Loaded "${loaded.name}" package does not provide read/write or SerialPort.`);
    }

    const pduData =
      action === 'write'
        ? parseHexBytes(msg.payload)
        : Buffer.from([slot & 0xff, Math.max(1, Math.min(244, length)) & 0xff]);
    const fc = action === 'write' ? 0x5d : 0x4c; // SRD/FDL data exchange function code
    const frame = buildProfibusSd2Frame(stationAddress, 0x00, fc, pduData);
    this.hooks.setStatus(node.id, { fill: 'blue', shape: 'dot', text: `dp ${action} @${stationAddress}` });

    const resp = await openSerialAndExchange(
      SerialPort,
      { path: serialPort, baudRate, dataBits: 8, stopBits: 1, parity: 'even' },
      frame,
      timeoutMs,
      Math.max(50, Math.ceil(45000 / Math.max(300, baudRate))),
    );
    const parsed = parseProfibusFrame(resp);
    this.hooks.setStatus(node.id, {
      fill: parsed.valid ? 'green' : 'yellow',
      shape: 'dot',
      text: `${parsed.type} ${parsed.data.length}B`,
    });
    this.hooks.send(node, {
      ...msg,
      payload: parsed.data.toString('hex').toUpperCase(),
      rawBuffer: resp,
      frameType: parsed.type,
      checksumValid: parsed.valid,
      stationAddress,
      slot,
      length,
      protocol: 'profibus',
    });
  }

  public async execProfinet(
    node: FlowNode,
    msg: Record<string, unknown>,
    loaded: { name: string; mod: Record<string, unknown> } | null,
  ): Promise<void> {
    const host = String(resolveOpt(msg, node, 'host') || '').trim();
    const iface = String(resolveOpt(msg, node, 'interface') || '').trim();
    const stationName = String(resolveOpt(msg, node, 'stationName') || '').trim();
    const slot = resolveNum(msg, node, 'slot', 1);
    const subslot = resolveNum(msg, node, 'subslot', 1);
    const action = String(resolveOpt(msg, node, 'action') || 'read').toLowerCase();
    const timeoutMs = clampTimeout(resolveOpt(msg, node, 'timeout'), 5000);
    const port = resolveNum(msg, node, 'port', 34964); // Standard PROFINET IO CM DCE/RPC UDP port

    if (loaded) {
      const ClientCtor = (loaded.mod.ProfinetClient || loaded.mod.Profinet || loaded.mod.default) as
        | (new (opts: Record<string, unknown>) => Record<string, unknown>)
        | undefined;
      if (typeof ClientCtor === 'function') {
        const client = new ClientCtor({ host, interface: iface, stationName, slot, subslot });
        if (typeof client.connect === 'function') await Promise.resolve((client.connect as () => unknown)());
        try {
          const op = action === 'write' ? client.write : client.read;
          if (typeof op === 'function') {
            const payload = await Promise.resolve(
              action === 'write'
                ? (op as (s: number, ss: number, d: unknown) => unknown)(slot, subslot, msg.payload)
                : (op as (s: number, ss: number) => unknown)(slot, subslot),
            );
            this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `pn ${action} ok` });
            this.hooks.send(node, {
              ...msg,
              payload,
              host,
              stationName,
              slot,
              subslot,
              protocol: 'profinet',
            });
            return;
          }
        } finally {
          if (typeof client.close === 'function') void Promise.resolve((client.close as () => unknown)()).catch(() => {});
          else if (typeof client.disconnect === 'function') {
            void Promise.resolve((client.disconnect as () => unknown)()).catch(() => {});
          }
        }
      }
      const directFn = action === 'write' ? loaded.mod.write : loaded.mod.read;
      if (typeof directFn === 'function') {
        const payload = await Promise.resolve(
          (directFn as (opts: Record<string, unknown>) => unknown)({
            host,
            interface: iface,
            stationName,
            slot,
            subslot,
            data: msg.payload,
          }),
        );
        this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `pn ${action} ok` });
        this.hooks.send(node, { ...msg, payload, host, stationName, slot, subslot, protocol: 'profinet' });
        return;
      }
    }

    // Native UDP PROFINET IO CM DCE/RPC exchange when device IP/host is provided
    if (!host) {
      throw new Error('PROFINET Device IP / Host is required for native UDP exchange (or install node-profinet).');
    }
    if (BLOCKED_METADATA_HOSTS.has(host.toLowerCase())) {
      throw new Error(`Blocked metadata host: ${host}`);
    }
    const safePort = Math.trunc(port);
    if (!Number.isInteger(safePort) || safePort < 1 || safePort > 65535) {
      throw new Error('PROFINET port must be an integer between 1 and 65535.');
    }

    const outPayload =
      action === 'write' && msg.payload !== undefined ? parseHexBytes(msg.payload) : Buffer.alloc(0);
    const packet = buildProfinetPacket(action, slot, subslot, outPayload);
    this.hooks.setStatus(node.id, { fill: 'blue', shape: 'dot', text: `pn ${host}:${safePort}` });

    const sock = dgram.createSocket('udp4');
    try {
      const resp = await new Promise<Buffer>((resolve, reject) => {
        let done = false;
        const timer = setTimeout(() => {
          if (done) return;
          done = true;
          reject(new Error(`PROFINET UDP timeout (${host}:${port})`));
        }, timeoutMs);
        sock.once('error', (err) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          reject(err);
        });
        sock.once('message', (data) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(data);
        });
        sock.send(packet, port, host, (err) => {
          if (err && !done) {
            done = true;
            clearTimeout(timer);
            reject(err);
          }
        });
      });
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `pn rx ${resp.length}B` });
      this.hooks.send(node, {
        ...msg,
        payload: resp.toString('hex').toUpperCase(),
        rawBuffer: resp,
        host,
        port,
        stationName,
        slot,
        subslot,
        protocol: 'profinet',
      });
    } finally {
      try {
        sock.close();
      } catch {
        // ignore close error
      }
    }
  }

  public async execEthercat(
    node: FlowNode,
    msg: Record<string, unknown>,
    loaded: { name: string; mod: Record<string, unknown> },
  ): Promise<void> {
    const iface = String(resolveOpt(msg, node, 'interface') || '').trim();
    if (!iface) throw new Error('EtherCAT NIC interface (e.g. eth0) is required.');
    const slavePosition = Math.max(0, Math.trunc(resolveNum(msg, node, 'slavePosition', 0)));
    const offset = Math.max(0, Math.trunc(resolveNum(msg, node, 'offset', 0)));
    const length = Math.max(1, Math.trunc(resolveNum(msg, node, 'length', 2)));
    const action = String(resolveOpt(msg, node, 'action') || 'read').toLowerCase();

    let master = this.ethercatMasters.get(node.id);
    if (!master) {
      const Ctor = (loaded.mod.EthercatMaster || loaded.mod.Master || loaded.mod.SOEM || loaded.mod.default) as
        | (new (opts?: unknown) => EthercatHandle)
        | undefined;
      if (typeof Ctor === 'function') {
        try {
          master = new Ctor(iface);
        } catch {
          master = new Ctor({ interface: iface, slavePosition });
        }
      } else if (typeof loaded.mod.createMaster === 'function') {
        master = (loaded.mod.createMaster as (opts: Record<string, unknown>) => EthercatHandle)({
          interface: iface,
          slavePosition,
        });
      } else {
        master = loaded.mod as unknown as EthercatHandle;
      }
      const initFn =
        (master as Record<string, unknown>).init ||
        (master as Record<string, unknown>).open ||
        (master as Record<string, unknown>).start;
      if (typeof initFn === 'function') {
        await Promise.resolve((initFn as () => unknown).call(master));
      }
      this.ethercatMasters.set(node.id, master);
    }

    if (action === 'write') {
      const data = parseHexBytes(msg.payload);
      if (typeof master.writePDO === 'function') {
        await Promise.resolve(master.writePDO(slavePosition, offset, data));
      } else if (typeof master.write === 'function') {
        await Promise.resolve(master.write(slavePosition, offset, data));
      } else if (typeof master.setOutput === 'function') {
        master.setOutput(slavePosition, data);
        if (typeof master.sendProcessData === 'function') await Promise.resolve(master.sendProcessData());
      } else {
        throw new Error(`Loaded "${loaded.name}" package does not expose writePDO/write/setOutput.`);
      }
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `ecat tx ${data.length}B` });
      this.hooks.send(node, {
        ...msg,
        payload: data.toString('hex').toUpperCase(),
        interface: iface,
        slavePosition,
        offset,
        protocol: 'ethercat',
      });
      return;
    }

    let raw: Buffer | Uint8Array | undefined;
    if (typeof master.readPDO === 'function') {
      raw = await Promise.resolve(master.readPDO(slavePosition, offset, length));
    } else if (typeof master.read === 'function') {
      raw = await Promise.resolve(master.read(slavePosition, offset, length));
    } else if (typeof master.getInput === 'function') {
      if (typeof master.sendProcessData === 'function') await Promise.resolve(master.sendProcessData());
      if (typeof master.receiveProcessData === 'function') await Promise.resolve(master.receiveProcessData(2000));
      const full = Buffer.from(master.getInput(slavePosition) || []);
      raw = full.subarray(offset, offset + length);
    } else {
      throw new Error(`Loaded "${loaded.name}" package does not expose readPDO/read/getInput.`);
    }

    const buf = Buffer.from(raw || []);
    this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `ecat rx ${buf.length}B` });
    this.hooks.send(node, {
      ...msg,
      payload: buf.toString('hex').toUpperCase(),
      rawBuffer: buf,
      interface: iface,
      slavePosition,
      offset,
      length,
      protocol: 'ethercat',
    });
  }
}
