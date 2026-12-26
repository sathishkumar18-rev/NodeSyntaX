// Pure Node.js industrial protocol servers matching ./protocol-codecs.ts byte-for-byte.
// Zero hardcoded hosts, zero mock seed data — memory banks start zeroed/empty and are
// populated by connected clients or incoming flow messages.

import dgram from 'node:dgram';
import net from 'node:net';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { FlowNode, NodeStatus } from '../../src/types/flow.ts';
import { NODES_DIR } from '../persistence.ts';
import { generateId } from '../red-utils.ts';
import {
  crc16Modbus,
  encodeRegisters,
  formatSlcanFrame,
  parseHexBytes,
  parseSlcanFrame,
} from './protocol-codecs.ts';

export interface IndustrialServerHooks {
  setStatus: (nodeId: string, status: NodeStatus) => void;
  emitError: (node: FlowNode, err: unknown, msg?: Record<string, unknown>) => void;
  send: (node: FlowNode, output: unknown) => void;
  isRunning: () => boolean;
}

const MAX_BUFFER_BYTES = 512 * 1024; // 512 KB per client buffer cap
const MAX_CLIENTS_PER_SERVER = 64;
const MAX_COAP_RESOURCES = 1024;
const MAX_TAGS = 4096;

function parseListenPort(raw: unknown): number {
  const n = Number(String(raw ?? '').trim());
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new Error('Port must be an integer between 1 and 65535');
  }
  return n;
}

function resolveBindHost(node: FlowNode): string {
  const h = String(node.host || '0.0.0.0').trim();
  return h || '0.0.0.0';
}

function loadOptionalPkg(packageNames: string[]): { name: string; mod: Record<string, unknown> } | null {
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

function toBool(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = String(v ?? '').trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'on';
}

function toByteBuffer(value: unknown, dataType: string, littleEndian: boolean): Buffer {
  if (Buffer.isBuffer(value)) return value;
  if (dataType === 'bool') {
    const arr = Array.isArray(value) ? value : [value];
    return Buffer.from(arr.map((x) => (toBool(x) ? 1 : 0)));
  }
  if (dataType === 'uint8') {
    const arr = Array.isArray(value) ? value : [value];
    return Buffer.from(arr.map((x) => Number(x) & 0xff));
  }
  if (dataType === 'utf8') {
    return Buffer.from(String(value ?? ''), 'utf8');
  }
  if (dataType === 'hex') {
    return parseHexBytes(value);
  }
  return encodeRegisters(value, dataType || 'uint16', littleEndian);
}

function formatServerErr(err: unknown): string {
  const e = err as NodeJS.ErrnoException;
  if (e?.code === 'EADDRINUSE') return 'port in use';
  if (e?.code === 'EACCES') return 'permission denied (port < 1024)';
  return String(e?.message || err).slice(0, 32);
}

interface SerialPortInstance {
  write: (data: Buffer, cb?: (err?: Error | null) => void) => void;
  on: (event: string, listener: (...args: unknown[]) => void) => void;
  close: (cb?: (err?: Error | null) => void) => void;
}

type SerialPortCtor = new (
  opts: Record<string, unknown>,
  cb?: (err?: Error | null) => void,
) => SerialPortInstance;

function resolveSerialCtor(mod: Record<string, unknown>): SerialPortCtor | null {
  if (typeof mod.SerialPort === 'function') return mod.SerialPort as SerialPortCtor;
  if (typeof mod.default === 'function') return mod.default as SerialPortCtor;
  if (typeof mod === 'function') return mod as unknown as SerialPortCtor;
  return null;
}

// ======================== MODBUS REGISTER BANK ========================
class ModbusBank {
  coils = new Uint8Array(65536);
  discreteInputs = new Uint8Array(65536);
  holdingRegisters = new Uint16Array(65536);
  inputRegisters = new Uint16Array(65536);

  handlePdu(
    pdu: Buffer,
  ): { reply: Buffer; event?: { action: 'read' | 'write'; fc: number; area: string; address: number; quantity: number; value?: unknown } } {
    if (pdu.length < 1) {
      return { reply: Buffer.from([0x80, 0x01]) };
    }
    const fc = pdu.readUInt8(0);
    const errPdu = (code: number) => ({ reply: Buffer.from([fc | 0x80, code]) });

    // FC01 Read Coils / FC02 Read Discrete Inputs
    if (fc === 1 || fc === 2) {
      if (pdu.length < 5) return errPdu(0x03);
      const addr = pdu.readUInt16BE(1);
      const qty = pdu.readUInt16BE(3);
      if (qty < 1 || qty > 2000) return errPdu(0x03);
      if (addr + qty > 65536) return errPdu(0x02);
      const bank = fc === 1 ? this.coils : this.discreteInputs;
      const byteCount = Math.ceil(qty / 8);
      const reply = Buffer.alloc(2 + byteCount);
      reply.writeUInt8(fc, 0);
      reply.writeUInt8(byteCount, 1);
      const bits: boolean[] = [];
      for (let i = 0; i < qty; i++) {
        const b = bank[addr + i] !== 0;
        bits.push(b);
        if (b) reply[2 + Math.floor(i / 8)] |= 1 << (i % 8);
      }
      return {
        reply,
        event: {
          action: 'read',
          fc,
          area: fc === 1 ? 'coil' : 'discrete',
          address: addr,
          quantity: qty,
          value: bits.length === 1 ? bits[0] : bits,
        },
      };
    }

    // FC03 Read Holding Registers / FC04 Read Input Registers
    if (fc === 3 || fc === 4) {
      if (pdu.length < 5) return errPdu(0x03);
      const addr = pdu.readUInt16BE(1);
      const qty = pdu.readUInt16BE(3);
      if (qty < 1 || qty > 125) return errPdu(0x03);
      if (addr + qty > 65536) return errPdu(0x02);
      const bank = fc === 3 ? this.holdingRegisters : this.inputRegisters;
      const byteCount = qty * 2;
      const reply = Buffer.alloc(2 + byteCount);
      reply.writeUInt8(fc, 0);
      reply.writeUInt8(byteCount, 1);
      const values: number[] = [];
      for (let i = 0; i < qty; i++) {
        const v = bank[addr + i];
        values.push(v);
        reply.writeUInt16BE(v, 2 + i * 2);
      }
      return {
        reply,
        event: {
          action: 'read',
          fc,
          area: fc === 3 ? 'holding' : 'input',
          address: addr,
          quantity: qty,
          value: values.length === 1 ? values[0] : values,
        },
      };
    }

    // FC05 Write Single Coil
    if (fc === 5) {
      if (pdu.length < 5) return errPdu(0x03);
      const addr = pdu.readUInt16BE(1);
      const val = pdu.readUInt16BE(3);
      if (val !== 0xff00 && val !== 0x0000) return errPdu(0x03);
      const bit = val === 0xff00;
      this.coils[addr] = bit ? 1 : 0;
      return {
        reply: Buffer.from(pdu.subarray(0, 5)),
        event: { action: 'write', fc: 5, area: 'coil', address: addr, quantity: 1, value: bit },
      };
    }

    // FC06 Write Single Holding Register
    if (fc === 6) {
      if (pdu.length < 5) return errPdu(0x03);
      const addr = pdu.readUInt16BE(1);
      const val = pdu.readUInt16BE(3);
      this.holdingRegisters[addr] = val;
      return {
        reply: Buffer.from(pdu.subarray(0, 5)),
        event: { action: 'write', fc: 6, area: 'holding', address: addr, quantity: 1, value: val },
      };
    }

    // FC15 Write Multiple Coils
    if (fc === 15) {
      if (pdu.length < 6) return errPdu(0x03);
      const addr = pdu.readUInt16BE(1);
      const qty = pdu.readUInt16BE(3);
      const byteCount = pdu.readUInt8(5);
      if (qty < 1 || qty > 1968 || byteCount !== Math.ceil(qty / 8) || pdu.length < 6 + byteCount) {
        return errPdu(0x03);
      }
      if (addr + qty > 65536) return errPdu(0x02);
      const bits: boolean[] = [];
      for (let i = 0; i < qty; i++) {
        const b = ((pdu[6 + Math.floor(i / 8)] || 0) & (1 << (i % 8))) !== 0;
        this.coils[addr + i] = b ? 1 : 0;
        bits.push(b);
      }
      const reply = Buffer.alloc(5);
      reply.writeUInt8(15, 0);
      reply.writeUInt16BE(addr, 1);
      reply.writeUInt16BE(qty, 3);
      return {
        reply,
        event: { action: 'write', fc: 15, area: 'coil', address: addr, quantity: qty, value: bits },
      };
    }

    // FC16 Write Multiple Holding Registers
    if (fc === 16) {
      if (pdu.length < 6) return errPdu(0x03);
      const addr = pdu.readUInt16BE(1);
      const qty = pdu.readUInt16BE(3);
      const byteCount = pdu.readUInt8(5);
      if (qty < 1 || qty > 123 || byteCount !== qty * 2 || pdu.length < 6 + byteCount) {
        return errPdu(0x03);
      }
      if (addr + qty > 65536) return errPdu(0x02);
      const values: number[] = [];
      for (let i = 0; i < qty; i++) {
        const v = pdu.readUInt16BE(6 + i * 2);
        this.holdingRegisters[addr + i] = v;
        values.push(v);
      }
      const reply = Buffer.alloc(5);
      reply.writeUInt8(16, 0);
      reply.writeUInt16BE(addr, 1);
      reply.writeUInt16BE(qty, 3);
      return {
        reply,
        event: { action: 'write', fc: 16, area: 'holding', address: addr, quantity: qty, value: values },
      };
    }

    return errPdu(0x01);
  }

  applyUpdate(msg: Record<string, unknown>): { area: string; address: number; count: number } {
    const area = String(msg.area || msg.registerType || 'holding').toLowerCase();
    const addr = Math.max(0, Math.min(65535, Math.floor(Number(msg.address ?? 0) || 0)));
    const rawVal = msg.values !== undefined ? msg.values : msg.value !== undefined ? msg.value : msg.payload;
    const dataType = String(msg.dataType || 'uint16');

    if (area === 'coil' || area === 'coils' || area === 'discrete' || area === 'discreteinputs') {
      const target = area.startsWith('discrete') ? this.discreteInputs : this.coils;
      const arr = Array.isArray(rawVal) ? rawVal : [rawVal];
      let count = 0;
      for (let i = 0; i < arr.length && addr + i < 65536; i++) {
        target[addr + i] = toBool(arr[i]) ? 1 : 0;
        count++;
      }
      return { area: area.startsWith('discrete') ? 'discrete' : 'coil', address: addr, count };
    }

    const target = area.startsWith('input') ? this.inputRegisters : this.holdingRegisters;
    const buf =
      dataType === 'uint16' || dataType === 'int16'
        ? encodeRegisters(rawVal, dataType, false)
        : toByteBuffer(rawVal, dataType, false);
    const padded = buf.length % 2 === 1 ? Buffer.concat([buf, Buffer.alloc(1)]) : buf;
    let count = 0;
    for (let i = 0; i + 1 < padded.length && addr + count < 65536; i += 2) {
      target[addr + count] = padded.readUInt16BE(i);
      count++;
    }
    return { area: area.startsWith('input') ? 'input' : 'holding', address: addr, count };
  }
}

// ======================== SLMP / MC 3E MEMORY BANK ========================
const SLMP_DEV_BY_BIN: Record<number, { name: string; bit: boolean }> = {
  0xa8: { name: 'D', bit: false },
  0xb4: { name: 'W', bit: false },
  0xaf: { name: 'R', bit: false },
  0xb0: { name: 'ZR', bit: false },
  0xa9: { name: 'SD', bit: false },
  0x90: { name: 'M', bit: true },
  0x9c: { name: 'X', bit: true },
  0x9d: { name: 'Y', bit: true },
  0xa0: { name: 'B', bit: true },
  0x92: { name: 'L', bit: true },
  0x91: { name: 'SM', bit: true },
};

const SLMP_DEV_BY_ASCII: Record<string, { name: string; bit: boolean }> = {
  'D*': { name: 'D', bit: false },
  'W*': { name: 'W', bit: false },
  'R*': { name: 'R', bit: false },
  ZR: { name: 'ZR', bit: false },
  SD: { name: 'SD', bit: false },
  'M*': { name: 'M', bit: true },
  'X*': { name: 'X', bit: true },
  'Y*': { name: 'Y', bit: true },
  'B*': { name: 'B', bit: true },
  'L*': { name: 'L', bit: true },
  SM: { name: 'SM', bit: true },
};

const SLMP_BIT_DEVICES = new Set(['M', 'X', 'Y', 'B', 'L', 'SM']);

class SlmpBank {
  private words = new Map<string, Uint16Array>();
  private bits = new Map<string, Uint8Array>();

  private getWordArea(name: string): Uint16Array {
    let a = this.words.get(name);
    if (!a) {
      a = new Uint16Array(65536);
      this.words.set(name, a);
    }
    return a;
  }

  private getBitArea(name: string): Uint8Array {
    let a = this.bits.get(name);
    if (!a) {
      a = new Uint8Array(65536);
      this.bits.set(name, a);
    }
    return a;
  }

  readWords(name: string, addr: number, pts: number, littleEndian: boolean): Buffer {
    const area = this.getWordArea(name);
    const buf = Buffer.alloc(pts * 2);
    for (let i = 0; i < pts; i++) {
      const v = addr + i < area.length ? area[addr + i] : 0;
      littleEndian ? buf.writeUInt16LE(v, i * 2) : buf.writeUInt16BE(v, i * 2);
    }
    return buf;
  }

  writeWords(name: string, addr: number, pts: number, data: Buffer, littleEndian: boolean): number[] {
    const area = this.getWordArea(name);
    const vals: number[] = [];
    for (let i = 0; i < pts && i * 2 + 1 < data.length; i++) {
      const v = littleEndian ? data.readUInt16LE(i * 2) : data.readUInt16BE(i * 2);
      if (addr + i < area.length) area[addr + i] = v;
      vals.push(v);
    }
    return vals;
  }

  readBits(name: string, addr: number, pts: number): boolean[] {
    const area = this.getBitArea(name);
    const out: boolean[] = [];
    for (let i = 0; i < pts; i++) {
      out.push(addr + i < area.length ? area[addr + i] !== 0 : false);
    }
    return out;
  }

  writeBits(name: string, addr: number, vals: boolean[]): void {
    const area = this.getBitArea(name);
    for (let i = 0; i < vals.length; i++) {
      if (addr + i < area.length) area[addr + i] = vals[i] ? 1 : 0;
    }
  }

  applyUpdate(msg: Record<string, unknown>): { device: string; address: number; count: number } {
    const device = String(msg.device || 'D').toUpperCase();
    const addr = Math.max(0, Math.min(65535, Math.floor(Number(msg.address ?? 0) || 0)));
    const rawVal = msg.values !== undefined ? msg.values : msg.value !== undefined ? msg.value : msg.payload;
    if (SLMP_BIT_DEVICES.has(device)) {
      const arr = Array.isArray(rawVal) ? rawVal.map(toBool) : [toBool(rawVal)];
      this.writeBits(device, addr, arr);
      return { device, address: addr, count: arr.length };
    }
    const dataType = String(msg.dataType || 'uint16');
    const buf = toByteBuffer(rawVal, dataType, true);
    const padded = buf.length % 2 === 1 ? Buffer.concat([buf, Buffer.alloc(1)]) : buf;
    const count = padded.length / 2;
    this.writeWords(device, addr, count, padded, true);
    return { device, address: addr, count };
  }
}

// ======================== OMRON FINS MEMORY BANK ========================
const FINS_AREA_BY_CODE: Record<number, { name: string; bit: boolean }> = {
  0x82: { name: 'DM', bit: false },
  0x02: { name: 'DM', bit: true },
  0xb0: { name: 'CIO', bit: false },
  0x30: { name: 'CIO', bit: true },
  0xb1: { name: 'WR', bit: false },
  0x31: { name: 'WR', bit: true },
  0xb2: { name: 'HR', bit: false },
  0x32: { name: 'HR', bit: true },
  0xb3: { name: 'AR', bit: false },
  0x33: { name: 'AR', bit: true },
};

class FinsBank {
  private words = new Map<string, Uint16Array>();

  private getArea(name: string): Uint16Array {
    let a = this.words.get(name);
    if (!a) {
      a = new Uint16Array(65536);
      this.words.set(name, a);
    }
    return a;
  }

  handleFrame(
    frame: Buffer,
  ): { reply: Buffer; event?: { action: 'read' | 'write'; area: string; address: number; bitOffset?: number; points: number; value?: unknown } } | null {
    if (frame.length < 12) return null;
    const dna = frame[3], da1 = frame[4], da2 = frame[5];
    const sna = frame[6], sa1 = frame[7], sa2 = frame[8];
    const sid = frame[9];
    const mrc = frame[10], src = frame[11];

    const hdr = Buffer.from([0xc0, 0x00, 0x02, sna, sa1, sa2, dna, da1, da2, sid, mrc, src]);
    const errReply = (mres: number, sres: number) => ({
      reply: Buffer.concat([hdr, Buffer.from([mres, sres])]),
    });

    if (mrc !== 0x01 || (src !== 0x01 && src !== 0x02)) {
      return errReply(0x04, 0x01); // undefined command
    }
    if (frame.length < 18) return errReply(0x10, 0x02);
    const areaCode = frame[12];
    const entry = FINS_AREA_BY_CODE[areaCode];
    if (!entry) return errReply(0x11, 0x01); // area type error
    const addr = frame.readUInt16BE(13);
    const bitOffset = frame[15] & 0x0f;
    const pts = frame.readUInt16BE(16);
    if (pts < 1 || pts > 999) return errReply(0x11, 0x04);
    const area = this.getArea(entry.name);

    if (src === 0x01) {
      // Read
      if (entry.bit) {
        const out = Buffer.alloc(pts);
        const bits: boolean[] = [];
        for (let i = 0; i < pts; i++) {
          const totalBit = addr * 16 + bitOffset + i;
          const wIdx = Math.floor(totalBit / 16);
          const bIdx = totalBit % 16;
          const b = wIdx < area.length ? ((area[wIdx] >> bIdx) & 1) === 1 : false;
          out[i] = b ? 1 : 0;
          bits.push(b);
        }
        return {
          reply: Buffer.concat([hdr, Buffer.from([0x00, 0x00]), out]),
          event: { action: 'read', area: entry.name, address: addr, bitOffset, points: pts, value: bits.length === 1 ? bits[0] : bits },
        };
      }
      const out = Buffer.alloc(pts * 2);
      const vals: number[] = [];
      for (let i = 0; i < pts; i++) {
        const v = addr + i < area.length ? area[addr + i] : 0;
        out.writeUInt16BE(v, i * 2);
        vals.push(v);
      }
      return {
        reply: Buffer.concat([hdr, Buffer.from([0x00, 0x00]), out]),
        event: { action: 'read', area: entry.name, address: addr, points: pts, value: vals.length === 1 ? vals[0] : vals },
      };
    }

    // Write (0x0102)
    const data = frame.subarray(18);
    if (entry.bit) {
      const bits: boolean[] = [];
      for (let i = 0; i < pts && i < data.length; i++) {
        const totalBit = addr * 16 + bitOffset + i;
        const wIdx = Math.floor(totalBit / 16);
        const bIdx = totalBit % 16;
        const b = data[i] !== 0;
        if (wIdx < area.length) {
          if (b) area[wIdx] |= 1 << bIdx;
          else area[wIdx] &= ~(1 << bIdx);
        }
        bits.push(b);
      }
      return {
        reply: Buffer.concat([hdr, Buffer.from([0x00, 0x00])]),
        event: { action: 'write', area: entry.name, address: addr, bitOffset, points: pts, value: bits.length === 1 ? bits[0] : bits },
      };
    }

    const vals: number[] = [];
    for (let i = 0; i < pts && i * 2 + 1 < data.length; i++) {
      const v = data.readUInt16BE(i * 2);
      if (addr + i < area.length) area[addr + i] = v;
      vals.push(v);
    }
    return {
      reply: Buffer.concat([hdr, Buffer.from([0x00, 0x00])]),
      event: { action: 'write', area: entry.name, address: addr, points: pts, value: vals.length === 1 ? vals[0] : vals },
    };
  }

  applyUpdate(msg: Record<string, unknown>): { area: string; address: number; count: number } {
    const areaName = String(msg.area || 'DM').toUpperCase();
    const addr = Math.max(0, Math.min(65535, Math.floor(Number(msg.address ?? 0) || 0)));
    const bitOffset = Math.max(0, Math.min(15, Math.floor(Number(msg.bitOffset ?? 0) || 0)));
    const dataType = String(msg.dataType || 'uint16');
    const rawVal = msg.values !== undefined ? msg.values : msg.value !== undefined ? msg.value : msg.payload;
    const area = this.getArea(areaName);
    if (dataType === 'bool') {
      const arr = Array.isArray(rawVal) ? rawVal.map(toBool) : [toBool(rawVal)];
      arr.forEach((b, i) => {
        const totalBit = addr * 16 + bitOffset + i;
        const wIdx = Math.floor(totalBit / 16);
        const bIdx = totalBit % 16;
        if (wIdx < area.length) {
          if (b) area[wIdx] |= 1 << bIdx;
          else area[wIdx] &= ~(1 << bIdx);
        }
      });
      return { area: areaName, address: addr, count: arr.length };
    }
    const buf = toByteBuffer(rawVal, dataType, false);
    const padded = buf.length % 2 === 1 ? Buffer.concat([buf, Buffer.alloc(1)]) : buf;
    const count = padded.length / 2;
    for (let i = 0; i < count && addr + i < area.length; i++) {
      area[addr + i] = padded.readUInt16BE(i * 2);
    }
    return { area: areaName, address: addr, count };
  }
}

// ======================== SIEMENS S7 MEMORY BANK ========================
const S7_AREA_NAME: Record<number, string> = {
  0x81: 'I',
  0x82: 'Q',
  0x83: 'M',
  0x84: 'DB',
};

const S7_DEFAULT_AREA_BYTES = 4096;

class S7Bank {
  private areas = new Map<string, Buffer>();

  private getBuf(key: string, minSize = S7_DEFAULT_AREA_BYTES): Buffer {
    let b = this.areas.get(key);
    if (!b) {
      b = Buffer.alloc(Math.max(S7_DEFAULT_AREA_BYTES, minSize));
      this.areas.set(key, b);
    } else if (minSize > b.length && minSize <= 65536) {
      const grown = Buffer.alloc(Math.min(65536, Math.max(b.length * 2, minSize)));
      b.copy(grown);
      this.areas.set(key, grown);
      b = grown;
    }
    return b;
  }

  private areaKey(areaCode: number, dbNumber: number): string {
    const name = S7_AREA_NAME[areaCode] || 'DB';
    return name === 'DB' ? `DB${dbNumber}` : name;
  }

  wrapAck(pduRef: number, param: Buffer, data: Buffer, errClass = 0, errCode = 0): Buffer {
    const s7Hdr = Buffer.alloc(12);
    s7Hdr.writeUInt8(0x32, 0);
    s7Hdr.writeUInt8(0x03, 1); // Ack-Data
    s7Hdr.writeUInt16BE(0x0000, 2);
    s7Hdr.writeUInt16BE(pduRef & 0xffff, 4);
    s7Hdr.writeUInt16BE(param.length, 6);
    s7Hdr.writeUInt16BE(data.length, 8);
    s7Hdr.writeUInt8(errClass & 0xff, 10);
    s7Hdr.writeUInt8(errCode & 0xff, 11);
    const cotp = Buffer.from([0x02, 0xf0, 0x80]);
    const total = 4 + cotp.length + s7Hdr.length + param.length + data.length;
    const tpkt = Buffer.alloc(4);
    tpkt.writeUInt8(0x03, 0);
    tpkt.writeUInt8(0x00, 1);
    tpkt.writeUInt16BE(total, 2);
    return Buffer.concat([tpkt, cotp, s7Hdr, param, data]);
  }

  handleS7Pdu(
    s7: Buffer,
  ): {
    reply: Buffer;
    events: Array<{ action: 'read' | 'write'; area: string; dbNumber: number; byteOffset: number; bitOffset: number; bytes: number; value?: string }>;
  } {
    const events: Array<{ action: 'read' | 'write'; area: string; dbNumber: number; byteOffset: number; bitOffset: number; bytes: number; value?: string }> = [];
    if (s7.length < 10 || s7[0] !== 0x32) {
      return { reply: this.wrapAck(0, Buffer.alloc(0), Buffer.alloc(0), 0x81, 0x04), events };
    }
    const pduRef = s7.readUInt16BE(4);
    const paramLen = s7.readUInt16BE(6);
    const paramStart = 10;
    const dataStart = paramStart + paramLen;
    if (s7.length < dataStart || paramLen < 1) {
      return { reply: this.wrapAck(pduRef, Buffer.alloc(0), Buffer.alloc(0), 0x81, 0x04), events };
    }
    const fn = s7[paramStart];

    // Setup Communication (0xF0)
    if (fn === 0xf0) {
      const param = Buffer.from([0xf0, 0x00, 0x00, 0x01, 0x00, 0x01, 0x01, 0xe0]);
      return { reply: this.wrapAck(pduRef, param, Buffer.alloc(0)), events };
    }

    // Read Var (0x04)
    if (fn === 0x04 && paramLen >= 2) {
      const itemCount = s7[paramStart + 1];
      const respItems: Buffer[] = [];
      let cursor = paramStart + 2;
      for (let i = 0; i < itemCount; i++) {
        if (cursor + 12 > dataStart) {
          respItems.push(Buffer.from([0x0a, 0x00, 0x00, 0x00]));
          break;
        }
        const transportSize = s7[cursor + 3]; // 0x01 bit, 0x02 byte
        const length = s7.readUInt16BE(cursor + 4);
        const dbNumber = s7.readUInt16BE(cursor + 6);
        const areaCode = s7[cursor + 8];
        const bitAddr = (s7[cursor + 9] << 16) | (s7[cursor + 10] << 8) | s7[cursor + 11];
        cursor += 12;

        const isBit = transportSize === 0x01;
        const byteOffset = Math.floor(bitAddr / 8);
        const bitOffset = bitAddr % 8;
        const byteCount = isBit ? 1 : Math.max(1, Math.min(4096, length));
        const key = this.areaKey(areaCode, dbNumber);
        const buf = this.getBuf(key, byteOffset + byteCount);

        if (isBit) {
          const b = ((buf[byteOffset] >> bitOffset) & 1) === 1;
          const item = Buffer.from([0xff, 0x03, 0x00, 0x01, b ? 1 : 0]);
          respItems.push(i < itemCount - 1 ? Buffer.concat([item, Buffer.from([0x00])]) : item);
          events.push({ action: 'read', area: S7_AREA_NAME[areaCode] || 'DB', dbNumber, byteOffset, bitOffset, bytes: 1, value: b ? '1' : '0' });
        } else {
          const slice = Buffer.from(buf.subarray(byteOffset, byteOffset + byteCount));
          const hdr = Buffer.alloc(4);
          hdr.writeUInt8(0xff, 0);
          hdr.writeUInt8(0x04, 1); // byte/word/dword (length in bits)
          hdr.writeUInt16BE(slice.length * 8, 2);
          const item = Buffer.concat([hdr, slice]);
          const pad = i < itemCount - 1 && slice.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
          respItems.push(Buffer.concat([item, pad]));
          events.push({ action: 'read', area: S7_AREA_NAME[areaCode] || 'DB', dbNumber, byteOffset, bitOffset: 0, bytes: slice.length, value: slice.toString('hex').toUpperCase() });
        }
      }
      const param = Buffer.from([0x04, itemCount]);
      return { reply: this.wrapAck(pduRef, param, Buffer.concat(respItems)), events };
    }

    // Write Var (0x05)
    if (fn === 0x05 && paramLen >= 2) {
      const itemCount = s7[paramStart + 1];
      const returnCodes: number[] = [];
      let pCursor = paramStart + 2;
      let dCursor = dataStart;
      for (let i = 0; i < itemCount; i++) {
        if (pCursor + 12 > dataStart || dCursor + 4 > s7.length) {
          returnCodes.push(0x0a);
          break;
        }
        const transportSize = s7[pCursor + 3];
        const dbNumber = s7.readUInt16BE(pCursor + 6);
        const areaCode = s7[pCursor + 8];
        const bitAddr = (s7[pCursor + 9] << 16) | (s7[pCursor + 10] << 8) | s7[pCursor + 11];
        pCursor += 12;

        const dataTransport = s7[dCursor + 1];
        const rawLen = s7.readUInt16BE(dCursor + 2);
        const byteLen = dataTransport === 0x03 ? Math.max(1, Math.ceil(rawLen / 8)) : dataTransport === 0x04 ? Math.ceil(rawLen / 8) : rawLen;
        const payload = s7.subarray(dCursor + 4, dCursor + 4 + byteLen);
        dCursor += 4 + byteLen;
        if (i < itemCount - 1 && byteLen % 2 === 1) dCursor += 1;

        const isBit = transportSize === 0x01 || dataTransport === 0x03;
        const byteOffset = Math.floor(bitAddr / 8);
        const bitOffset = bitAddr % 8;
        const key = this.areaKey(areaCode, dbNumber);
        const buf = this.getBuf(key, byteOffset + Math.max(1, payload.length));

        if (isBit && payload.length > 0) {
          const b = payload[0] !== 0;
          if (b) buf[byteOffset] |= 1 << bitOffset;
          else buf[byteOffset] &= ~(1 << bitOffset);
          events.push({ action: 'write', area: S7_AREA_NAME[areaCode] || 'DB', dbNumber, byteOffset, bitOffset, bytes: 1, value: b ? '1' : '0' });
        } else if (payload.length > 0) {
          payload.copy(buf, byteOffset);
          events.push({ action: 'write', area: S7_AREA_NAME[areaCode] || 'DB', dbNumber, byteOffset, bitOffset: 0, bytes: payload.length, value: payload.toString('hex').toUpperCase() });
        }
        returnCodes.push(0xff);
      }
      const param = Buffer.from([0x05, itemCount]);
      return { reply: this.wrapAck(pduRef, param, Buffer.from(returnCodes)), events };
    }

    return { reply: this.wrapAck(pduRef, Buffer.alloc(0), Buffer.alloc(0), 0x81, 0x04), events };
  }

  applyUpdate(msg: Record<string, unknown>): { area: string; dbNumber: number; byteOffset: number; bytes: number } {
    const areaRaw = String(msg.area || 'DB').toUpperCase();
    const area = areaRaw === 'E' ? 'I' : areaRaw === 'A' ? 'Q' : areaRaw;
    const dbNumber = Math.max(0, Math.floor(Number(msg.dbNumber ?? 1) || 0));
    const byteOffset = Math.max(0, Math.floor(Number(msg.byteOffset ?? msg.offset ?? 0) || 0));
    const bitOffset = Math.max(0, Math.min(7, Math.floor(Number(msg.bitOffset ?? 0) || 0)));
    const dataType = String(msg.dataType || 'uint16');
    const rawVal = msg.value !== undefined ? msg.value : msg.payload;
    const key = area === 'DB' ? `DB${dbNumber}` : area;
    if (dataType === 'bool') {
      const buf = this.getBuf(key, byteOffset + 1);
      if (toBool(rawVal)) buf[byteOffset] |= 1 << bitOffset;
      else buf[byteOffset] &= ~(1 << bitOffset);
      return { area, dbNumber, byteOffset, bytes: 1 };
    }
    const valBuf = toByteBuffer(rawVal, dataType, false);
    const buf = this.getBuf(key, byteOffset + valBuf.length);
    valBuf.copy(buf, byteOffset);
    return { area, dbNumber, byteOffset, bytes: valBuf.length };
  }
}

// ======================== COAP OPTION PARSER ========================
function parseCoapRequest(buf: Buffer): {
  type: number;
  method: number;
  messageId: number;
  token: Buffer;
  path: string;
  query: string;
  contentFormat?: number;
  payload: Buffer;
} | null {
  if (buf.length < 4) return null;
  const first = buf.readUInt8(0);
  const ver = (first >> 6) & 0x03;
  if (ver !== 1) return null;
  const type = (first >> 4) & 0x03;
  const tkl = first & 0x0f;
  if (tkl > 8 || 4 + tkl > buf.length) return null;
  const method = buf.readUInt8(1);
  const messageId = buf.readUInt16BE(2);
  const token = buf.subarray(4, 4 + tkl);

  let pos = 4 + tkl;
  let lastOpt = 0;
  const pathSegs: string[] = [];
  const querySegs: string[] = [];
  let contentFormat: number | undefined;
  let payload: Buffer = Buffer.alloc(0);

  while (pos < buf.length) {
    const b = buf[pos++];
    if (b === 0xff) {
      payload = Buffer.from(buf.subarray(pos));
      break;
    }
    let delta = (b >> 4) & 0x0f;
    let len = b & 0x0f;
    if (delta === 13) {
      if (pos >= buf.length) return null;
      delta = buf[pos++] + 13;
    } else if (delta === 14) {
      if (pos + 2 > buf.length) return null;
      delta = buf.readUInt16BE(pos) + 269;
      pos += 2;
    } else if (delta === 15) {
      return null;
    }
    if (len === 13) {
      if (pos >= buf.length) return null;
      len = buf[pos++] + 13;
    } else if (len === 14) {
      if (pos + 2 > buf.length) return null;
      len = buf.readUInt16BE(pos) + 269;
      pos += 2;
    } else if (len === 15) {
      return null;
    }
    if (pos + len > buf.length) return null;
    const val = buf.subarray(pos, pos + len);
    pos += len;
    lastOpt += delta;
    if (lastOpt === 11) pathSegs.push(val.toString('utf8'));
    else if (lastOpt === 15) querySegs.push(val.toString('utf8'));
    else if (lastOpt === 12) {
      contentFormat = val.length === 0 ? 0 : val.length === 1 ? val[0] : val.readUInt16BE(0);
    }
  }

  const p = '/' + pathSegs.join('/');
  return { type, method, messageId, token, path: p, query: querySegs.join('&'), contentFormat, payload };
}

function buildCoapReply(reqType: number, codeClass: number, codeDetail: number, messageId: number, token: Buffer, payload?: Buffer): Buffer {
  const type = reqType === 0 ? 2 : 1; // ACK for CON, NON for NON
  const hdr = Buffer.alloc(4);
  hdr.writeUInt8((1 << 6) | (type << 4) | (token.length & 0x0f), 0);
  hdr.writeUInt8(((codeClass & 0x07) << 5) | (codeDetail & 0x1f), 1);
  hdr.writeUInt16BE(messageId & 0xffff, 2);
  if (payload && payload.length > 0) {
    return Buffer.concat([hdr, token, Buffer.from([0xff]), payload]);
  }
  return Buffer.concat([hdr, token]);
}

// ======================== CIP PATH PARSER ========================
function parseCipPath(buf: Buffer, pathBytesLen: number): {
  tag?: string;
  classId?: number;
  instanceId?: number;
  attributeId?: number;
} {
  let pos = 0;
  const tagParts: string[] = [];
  let classId: number | undefined;
  let instanceId: number | undefined;
  let attributeId: number | undefined;
  while (pos < pathBytesLen && pos < buf.length) {
    const seg = buf[pos++];
    if (seg === 0x91) {
      if (pos >= buf.length) break;
      const len = buf[pos++];
      if (pos + len > buf.length) break;
      tagParts.push(buf.subarray(pos, pos + len).toString('ascii'));
      pos += len;
      if (len % 2 === 1 && pos < pathBytesLen) pos++; // pad byte
    } else if (seg === 0x20 && pos < buf.length) {
      classId = buf[pos++];
    } else if (seg === 0x21 && pos + 2 < buf.length) {
      pos++; // pad
      classId = buf.readUInt16LE(pos);
      pos += 2;
    } else if (seg === 0x24 && pos < buf.length) {
      instanceId = buf[pos++];
    } else if (seg === 0x25 && pos + 2 < buf.length) {
      pos++;
      instanceId = buf.readUInt16LE(pos);
      pos += 2;
    } else if (seg === 0x30 && pos < buf.length) {
      attributeId = buf[pos++];
    } else if (seg === 0x31 && pos + 2 < buf.length) {
      pos++;
      attributeId = buf.readUInt16LE(pos);
      pos += 2;
    } else {
      break;
    }
  }
  return {
    tag: tagParts.length > 0 ? tagParts.join('.') : undefined,
    classId,
    instanceId,
    attributeId,
  };
}

// ======================== SERVER MANAGER ========================
export class IndustrialServerManager {
  private hooks: IndustrialServerHooks;
  private tcpServers = new Map<string, net.Server>();
  private socketsByNode = new Map<string, Set<net.Socket>>();
  private udpSockets = new Map<string, dgram.Socket>();
  private serialPorts = new Map<string, SerialPortInstance>();

  // Live protocol stores per node ID
  private modbusBanks = new Map<string, ModbusBank>();
  private slmpBanks = new Map<string, SlmpBank>();
  private finsBanks = new Map<string, FinsBank>();
  private s7Banks = new Map<string, S7Bank>();
  private eipTags = new Map<string, Map<string, Buffer>>();
  private eipAttrs = new Map<string, Map<string, Buffer>>();
  private coapResources = new Map<string, Map<string, { payload: Buffer; contentFormat?: number }>>();
  private canopenDicts = new Map<string, Map<string, Buffer>>();
  private profinetSlots = new Map<string, Map<string, Buffer>>();
  private sessionSeq = 0x1000;

  constructor(hooks: IndustrialServerHooks) {
    this.hooks = hooks;
  }

  public disposeAll(): void {
    for (const sockets of this.socketsByNode.values()) {
      for (const s of sockets) {
        try {
          s.removeAllListeners();
          s.destroy();
        } catch {
          // ignore
        }
      }
    }
    this.socketsByNode.clear();

    for (const srv of this.tcpServers.values()) {
      try {
        srv.removeAllListeners();
        srv.close();
      } catch {
        // ignore
      }
    }
    this.tcpServers.clear();

    for (const udp of this.udpSockets.values()) {
      try {
        udp.removeAllListeners();
        udp.close();
      } catch {
        // ignore
      }
    }
    this.udpSockets.clear();

    for (const sp of this.serialPorts.values()) {
      try {
        sp.close();
      } catch {
        // ignore
      }
    }
    this.serialPorts.clear();

    this.modbusBanks.clear();
    this.slmpBanks.clear();
    this.finsBanks.clear();
    this.s7Banks.clear();
    this.eipTags.clear();
    this.eipAttrs.clear();
    this.coapResources.clear();
    this.canopenDicts.clear();
    this.profinetSlots.clear();
  }

  private trackSocket(nodeId: string, sock: net.Socket): boolean {
    let set = this.socketsByNode.get(nodeId);
    if (!set) {
      set = new Set();
      this.socketsByNode.set(nodeId, set);
    }
    if (set.size >= MAX_CLIENTS_PER_SERVER) {
      sock.destroy();
      return false;
    }
    set.add(sock);
    sock.on('close', () => set?.delete(sock));
    sock.on('error', () => {
      // ignore client reset errors
    });
    return true;
  }

  private bindTcp(node: FlowNode, port: number, label: string, onClient: (socket: net.Socket) => void): void {
    const bindHost = resolveBindHost(node);
    const srv = net.createServer((socket) => {
      if (!this.trackSocket(node.id, socket)) return;
      onClient(socket);
    });
    srv.on('error', (err) => {
      this.hooks.setStatus(node.id, { fill: 'red', shape: 'dot', text: formatServerErr(err) });
      this.hooks.emitError(node, err);
    });
    srv.listen(port, bindHost, () => {
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `${label} :${port}` });
    });
    this.tcpServers.set(node.id, srv);
  }

  private shouldEmitRead(node: FlowNode): boolean {
    return node.emitReads === true || String(node.emitReads) === 'true';
  }

  private getPortOrWarn(node: FlowNode): number | null {
    const raw = String(node.port || '').trim();
    if (!raw) {
      this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set listen port' });
      return null;
    }
    try {
      return parseListenPort(raw);
    } catch (err) {
      this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: (err as Error).message.slice(0, 26) });
      return null;
    }
  }

  // ======================== INIT ========================
  public initNode(node: FlowNode): void {
    switch (node.type) {
      case 'modbus tcp server':
        this.initModbusTcpServer(node);
        return;
      case 'modbus rtu server':
        this.initModbusRtuServer(node);
        return;
      case 'slmp server':
      case 'mc protocol server':
        this.initSlmpServer(node);
        return;
      case 'fins server':
        this.initFinsServer(node);
        return;
      case 's7 server':
        this.initS7Server(node);
        return;
      case 'ethernet ip server':
      case 'cip server':
        this.initEipServer(node);
        return;
      case 'coap server':
        this.initCoapServer(node);
        return;
      case 'canbus server':
      case 'canopen server':
        this.initCanServer(node);
        return;
      case 'profinet server':
        this.initProfinetServer(node);
        return;
      case 'profibus server':
        this.initProfibusServer(node);
        return;
      case 'ethercat server':
        this.initEthercatServer(node);
        return;
    }
  }

  private initModbusTcpServer(node: FlowNode): void {
    const port = this.getPortOrWarn(node);
    if (port === null) return;
    const bank = new ModbusBank();
    this.modbusBanks.set(node.id, bank);
    const unitFilter = Number(node.unitId ?? 0) || 0;

    this.bindTcp(node, port, 'modbus tcp', (sock) => {
      let acc: Buffer = Buffer.alloc(0);
      sock.on('data', (chunk) => {
        if (!this.hooks.isRunning()) return;
        acc = Buffer.concat([acc, chunk]);
        if (acc.length > MAX_BUFFER_BYTES) {
          acc = Buffer.alloc(0);
          sock.destroy();
          return;
        }
        while (acc.length >= 7) {
          const mbapLen = acc.readUInt16BE(4);
          if (mbapLen < 2 || mbapLen > 260) {
            acc = Buffer.alloc(0);
            break;
          }
          const frameLen = 6 + mbapLen;
          if (acc.length < frameLen) break;
          const frame = acc.subarray(0, frameLen);
          acc = acc.subarray(frameLen);

          const txId = frame.readUInt16BE(0);
          const unitId = frame.readUInt8(6);
          if (unitFilter > 0 && unitId !== unitFilter && unitId !== 0) continue;
          const pdu = frame.subarray(7);
          const { reply, event } = bank.handlePdu(pdu);

          const respHdr = Buffer.alloc(7);
          respHdr.writeUInt16BE(txId, 0);
          respHdr.writeUInt16BE(0, 2);
          respHdr.writeUInt16BE(reply.length + 1, 4);
          respHdr.writeUInt8(unitId, 6);
          sock.write(Buffer.concat([respHdr, reply]));

          if (event && (event.action === 'write' || this.shouldEmitRead(node))) {
            this.hooks.send(node, {
              _msgid: generateId(),
              payload: event.value,
              topic: `modbus/${event.area}/${event.address}`,
              protocol: 'modbus-tcp-server',
              unitId,
              ip: sock.remoteAddress,
              port: sock.remotePort,
              ...event,
            });
          }
        }
      });
    });
  }

  private initModbusRtuServer(node: FlowNode): void {
    const bank = new ModbusBank();
    this.modbusBanks.set(node.id, bank);
    const unitFilter = Number(node.unitId ?? 1) || 0;
    const transport = String(node.transport || 'rtu-over-tcp');

    const handleRtuStream = (getBuf: () => Buffer, setBuf: (b: Buffer) => void, writeFn: (data: Buffer) => void, meta: Record<string, unknown>) => {
      let acc = getBuf();
      while (acc.length >= 4) {
        const fc = acc[1];
        let expected = 8;
        if (fc === 15 || fc === 16) {
          if (acc.length < 7) break;
          expected = 9 + acc[6];
        } else if (fc !== 1 && fc !== 2 && fc !== 3 && fc !== 4 && fc !== 5 && fc !== 6) {
          expected = 8;
        }
        if (acc.length < expected) break;
        const frame = acc.subarray(0, expected);
        const body = frame.subarray(0, expected - 2);
        const gotCrc = frame.readUInt16LE(expected - 2);
        const calcCrc = crc16Modbus(body);
        if (gotCrc !== calcCrc) {
          acc = acc.subarray(1);
          continue;
        }
        acc = acc.subarray(expected);
        const unitId = body[0];
        if (unitFilter > 0 && unitId !== unitFilter && unitId !== 0) continue;
        const pdu = body.subarray(1);
        const { reply, event } = bank.handlePdu(pdu);
        const respBody = Buffer.concat([Buffer.from([unitId]), reply]);
        const crcBuf = Buffer.alloc(2);
        crcBuf.writeUInt16LE(crc16Modbus(respBody), 0);
        writeFn(Buffer.concat([respBody, crcBuf]));

        if (event && (event.action === 'write' || this.shouldEmitRead(node))) {
          this.hooks.send(node, {
            _msgid: generateId(),
            payload: event.value,
            topic: `modbus-rtu/${event.area}/${event.address}`,
            protocol: 'modbus-rtu-server',
            unitId,
            ...meta,
            ...event,
          });
        }
      }
      setBuf(acc);
    };

    if (transport === 'serial') {
      const serialPath = String(node.serialPort || '').trim();
      if (!serialPath) {
        this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set serial port' });
        return;
      }
      const loaded = loadOptionalPkg(['serialport']);
      const Ctor = loaded ? resolveSerialCtor(loaded.mod) : null;
      if (!Ctor) {
        this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'install serialport' });
        return;
      }
      try {
        const sp = new Ctor(
          {
            path: serialPath,
            baudRate: Number(node.baudRate || 9600),
            dataBits: Number(node.dataBits || 8),
            stopBits: Number(node.stopBits || 1),
            parity: String(node.parity || 'none'),
          },
          (err) => {
            if (err) {
              this.hooks.setStatus(node.id, { fill: 'red', shape: 'dot', text: formatServerErr(err) });
              this.hooks.emitError(node, err);
            } else {
              this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `rtu ${serialPath}` });
            }
          },
        );
        let acc: Buffer = Buffer.alloc(0);
        sp.on('data', (chunk) => {
          if (!this.hooks.isRunning() || !Buffer.isBuffer(chunk)) return;
          acc = Buffer.concat([acc, chunk]);
          if (acc.length > MAX_BUFFER_BYTES) acc = Buffer.alloc(0);
          handleRtuStream(
            () => acc,
            (b) => { acc = b; },
            (data) => sp.write(data),
            { serialPort: serialPath },
          );
        });
        sp.on('error', (err) => this.hooks.emitError(node, err));
        this.serialPorts.set(node.id, sp);
      } catch (err) {
        this.hooks.setStatus(node.id, { fill: 'red', shape: 'dot', text: formatServerErr(err) });
        this.hooks.emitError(node, err);
      }
      return;
    }

    const port = this.getPortOrWarn(node);
    if (port === null) return;
    this.bindTcp(node, port, 'modbus rtu', (sock) => {
      let acc: Buffer = Buffer.alloc(0);
      sock.on('data', (chunk) => {
        if (!this.hooks.isRunning()) return;
        acc = Buffer.concat([acc, chunk]);
        if (acc.length > MAX_BUFFER_BYTES) {
          acc = Buffer.alloc(0);
          sock.destroy();
          return;
        }
        handleRtuStream(
          () => acc,
          (b) => { acc = b; },
          (data) => sock.write(data),
          { ip: sock.remoteAddress, port: sock.remotePort },
        );
      });
    });
  }

  private initSlmpServer(node: FlowNode): void {
    const port = this.getPortOrWarn(node);
    if (port === null) return;
    const bank = new SlmpBank();
    this.slmpBanks.set(node.id, bank);
    const label = node.type === 'mc protocol server' ? 'mc 3e' : 'slmp 3e';

    this.bindTcp(node, port, label, (sock) => {
      let acc: Buffer = Buffer.alloc(0);
      sock.on('data', (chunk) => {
        if (!this.hooks.isRunning()) return;
        acc = Buffer.concat([acc, chunk]);
        if (acc.length > MAX_BUFFER_BYTES) {
          acc = Buffer.alloc(0);
          sock.destroy();
          return;
        }

        while (acc.length >= 9) {
          // 3E ASCII starts with "5000" (0x35 0x30 0x30 0x30)
          if (acc[0] === 0x35 && acc[1] === 0x30 && acc[2] === 0x30 && acc[3] === 0x30) {
            if (acc.length < 18) break;
            const textHdr = acc.subarray(0, 18).toString('ascii');
            const bodyLen = parseInt(textHdr.slice(14, 18), 16);
            if (!Number.isFinite(bodyLen) || bodyLen < 24 || bodyLen > 16384) {
              acc = Buffer.alloc(0);
              break;
            }
            const totalLen = 18 + bodyLen;
            if (acc.length < totalLen) break;
            const frame = acc.subarray(0, totalLen).toString('ascii');
            acc = acc.subarray(totalLen);

            const netPcIoStn = frame.slice(4, 14);
            const cmd = parseInt(frame.slice(22, 26), 16);
            const devAscii = frame.slice(30, 32);
            const addr = parseInt(frame.slice(32, 38), 10);
            const pts = parseInt(frame.slice(38, 42), 16);
            const dev = SLMP_DEV_BY_ASCII[devAscii];

            const makeAsciiReply = (endCode: number, dataHex = '') => {
              const payload = endCode.toString(16).padStart(4, '0').toUpperCase() + dataHex;
              const lenHex = payload.length.toString(16).padStart(4, '0').toUpperCase();
              return Buffer.from('D000' + netPcIoStn + lenHex + payload, 'ascii');
            };

            if (!dev || !Number.isFinite(addr) || !Number.isFinite(pts) || pts < 1 || pts > 960) {
              sock.write(makeAsciiReply(0xc059));
              continue;
            }

            if (cmd === 0x0401) {
              // Read
              if (dev.bit) {
                const bits = bank.readBits(dev.name, addr, pts);
                sock.write(makeAsciiReply(0, bits.map((b) => (b ? '1' : '0')).join('')));
                if (this.shouldEmitRead(node)) {
                  this.hooks.send(node, {
                    _msgid: generateId(),
                    payload: bits.length === 1 ? bits[0] : bits,
                    topic: `${node.type}/${dev.name}${addr}`,
                    protocol: node.type,
                    frame: '3e-ascii',
                    action: 'read',
                    device: dev.name,
                    address: addr,
                    points: pts,
                    ip: sock.remoteAddress,
                  });
                }
              } else {
                const buf = bank.readWords(dev.name, addr, pts, false);
                sock.write(makeAsciiReply(0, buf.toString('hex').toUpperCase()));
                if (this.shouldEmitRead(node)) {
                  const vals: number[] = [];
                  for (let i = 0; i < pts; i++) vals.push(buf.readUInt16BE(i * 2));
                  this.hooks.send(node, {
                    _msgid: generateId(),
                    payload: vals.length === 1 ? vals[0] : vals,
                    topic: `${node.type}/${dev.name}${addr}`,
                    protocol: node.type,
                    frame: '3e-ascii',
                    action: 'read',
                    device: dev.name,
                    address: addr,
                    points: pts,
                    ip: sock.remoteAddress,
                  });
                }
              }
            } else if (cmd === 0x1401) {
              const rawData = frame.slice(42);
              if (dev.bit) {
                const bits = rawData.slice(0, pts).split('').map((c) => c !== '0');
                bank.writeBits(dev.name, addr, bits);
                sock.write(makeAsciiReply(0));
                this.hooks.send(node, {
                  _msgid: generateId(),
                  payload: bits.length === 1 ? bits[0] : bits,
                  topic: `${node.type}/${dev.name}${addr}`,
                  protocol: node.type,
                  frame: '3e-ascii',
                  action: 'write',
                  device: dev.name,
                  address: addr,
                  points: pts,
                  ip: sock.remoteAddress,
                });
              } else {
                const wBuf = Buffer.from(rawData, 'hex');
                const vals = bank.writeWords(dev.name, addr, pts, wBuf, false);
                sock.write(makeAsciiReply(0));
                this.hooks.send(node, {
                  _msgid: generateId(),
                  payload: vals.length === 1 ? vals[0] : vals,
                  topic: `${node.type}/${dev.name}${addr}`,
                  protocol: node.type,
                  frame: '3e-ascii',
                  action: 'write',
                  device: dev.name,
                  address: addr,
                  points: pts,
                  ip: sock.remoteAddress,
                });
              }
            } else {
              sock.write(makeAsciiReply(0xc059));
            }
            continue;
          }

          // 3E Binary starts with 0x50 0x00
          if (acc[0] === 0x50 && acc[1] === 0x00) {
            const bodyLen = acc.readUInt16LE(7);
            if (bodyLen < 12 || bodyLen > 16384) {
              acc = Buffer.alloc(0);
              break;
            }
            const totalLen = 9 + bodyLen;
            if (acc.length < totalLen) break;
            const frame = acc.subarray(0, totalLen);
            acc = acc.subarray(totalLen);

            const makeBinReply = (endCode: number, data: Buffer = Buffer.alloc(0)) => {
              const hdr = Buffer.alloc(11);
              hdr[0] = 0xd0;
              hdr[1] = 0x00;
              hdr[2] = frame[2]; // net
              hdr[3] = frame[3]; // pc
              hdr[4] = frame[4]; // ioL
              hdr[5] = frame[5]; // ioH
              hdr[6] = frame[6]; // stn
              hdr.writeUInt16LE(2 + data.length, 7);
              hdr.writeUInt16LE(endCode, 9);
              return Buffer.concat([hdr, data]);
            };

            const cmd = frame.readUInt16LE(11);
            const addr = frame[15] | (frame[16] << 8) | (frame[17] << 16);
            const devCode = frame[18];
            const pts = frame.readUInt16LE(19);
            const dev = SLMP_DEV_BY_BIN[devCode];

            if (!dev || pts < 1 || pts > 960) {
              sock.write(makeBinReply(0xc059));
              continue;
            }

            if (cmd === 0x0401) {
              if (dev.bit) {
                const bits = bank.readBits(dev.name, addr, pts);
                const bitBytes = Buffer.alloc(Math.ceil(bits.length / 2));
                bits.forEach((b, i) => {
                  if (b) bitBytes[Math.floor(i / 2)] |= i % 2 === 0 ? 0x10 : 0x01;
                });
                sock.write(makeBinReply(0, bitBytes));
                if (this.shouldEmitRead(node)) {
                  this.hooks.send(node, {
                    _msgid: generateId(),
                    payload: bits.length === 1 ? bits[0] : bits,
                    topic: `${node.type}/${dev.name}${addr}`,
                    protocol: node.type,
                    frame: '3e-bin',
                    action: 'read',
                    device: dev.name,
                    address: addr,
                    points: pts,
                    ip: sock.remoteAddress,
                  });
                }
              } else {
                const data = bank.readWords(dev.name, addr, pts, true);
                sock.write(makeBinReply(0, data));
                if (this.shouldEmitRead(node)) {
                  const vals: number[] = [];
                  for (let i = 0; i < pts; i++) vals.push(data.readUInt16LE(i * 2));
                  this.hooks.send(node, {
                    _msgid: generateId(),
                    payload: vals.length === 1 ? vals[0] : vals,
                    topic: `${node.type}/${dev.name}${addr}`,
                    protocol: node.type,
                    frame: '3e-bin',
                    action: 'read',
                    device: dev.name,
                    address: addr,
                    points: pts,
                    ip: sock.remoteAddress,
                  });
                }
              }
            } else if (cmd === 0x1401) {
              const rawData = frame.subarray(21);
              if (dev.bit) {
                const bits: boolean[] = [];
                for (let i = 0; i < pts && Math.floor(i / 2) < rawData.length; i++) {
                  const byte = rawData[Math.floor(i / 2)];
                  bits.push(i % 2 === 0 ? ((byte >> 4) & 1) === 1 : (byte & 1) === 1);
                }
                bank.writeBits(dev.name, addr, bits);
                sock.write(makeBinReply(0));
                this.hooks.send(node, {
                  _msgid: generateId(),
                  payload: bits.length === 1 ? bits[0] : bits,
                  topic: `${node.type}/${dev.name}${addr}`,
                  protocol: node.type,
                  frame: '3e-bin',
                  action: 'write',
                  device: dev.name,
                  address: addr,
                  points: pts,
                  ip: sock.remoteAddress,
                });
              } else {
                const vals = bank.writeWords(dev.name, addr, pts, rawData, true);
                sock.write(makeBinReply(0));
                this.hooks.send(node, {
                  _msgid: generateId(),
                  payload: vals.length === 1 ? vals[0] : vals,
                  topic: `${node.type}/${dev.name}${addr}`,
                  protocol: node.type,
                  frame: '3e-bin',
                  action: 'write',
                  device: dev.name,
                  address: addr,
                  points: pts,
                  ip: sock.remoteAddress,
                });
              }
            } else {
              sock.write(makeBinReply(0xc059));
            }
            continue;
          }

          // Unknown framing byte — discard buffer
          acc = Buffer.alloc(0);
          break;
        }
      });
    });
  }

  private initFinsServer(node: FlowNode): void {
    const port = this.getPortOrWarn(node);
    if (port === null) return;
    const bank = new FinsBank();
    this.finsBanks.set(node.id, bank);
    const transport = String(node.transport || 'udp').toLowerCase();
    const serverNodeAddr = Math.max(1, Math.min(254, Math.floor(Number(node.nodeAddress ?? 10) || 10)));

    if (transport === 'tcp') {
      this.bindTcp(node, port, 'fins tcp', (sock) => {
        let acc: Buffer = Buffer.alloc(0);
        sock.on('data', (chunk) => {
          if (!this.hooks.isRunning()) return;
          acc = Buffer.concat([acc, chunk]);
          if (acc.length > MAX_BUFFER_BYTES) {
            acc = Buffer.alloc(0);
            sock.destroy();
            return;
          }
          while (acc.length >= 16) {
            if (acc.subarray(0, 4).toString('ascii') !== 'FINS') {
              acc = Buffer.alloc(0);
              break;
            }
            const len = acc.readUInt32BE(4);
            const total = 8 + len;
            if (len < 8 || total > 65536) {
              acc = Buffer.alloc(0);
              break;
            }
            if (acc.length < total) break;
            const packet = acc.subarray(0, total);
            acc = acc.subarray(total);
            const cmd = packet.readUInt32BE(8);

            if (cmd === 0) {
              // FINS/TCP node address handshake
              const reqClientNode = packet.length >= 20 ? packet.readUInt32BE(16) : 0;
              const resp = Buffer.alloc(24);
              resp.write('FINS', 0, 'ascii');
              resp.writeUInt32BE(16, 4);
              resp.writeUInt32BE(1, 8); // server node address reply
              resp.writeUInt32BE(0, 12); // error = 0
              resp.writeUInt32BE(reqClientNode || 1, 16);
              resp.writeUInt32BE(serverNodeAddr, 20);
              sock.write(resp);
              continue;
            }

            if (cmd === 2) {
              const finsFrame = packet.subarray(16);
              const handled = bank.handleFrame(finsFrame);
              if (!handled) continue;
              const hdr = Buffer.alloc(16);
              hdr.write('FINS', 0, 'ascii');
              hdr.writeUInt32BE(handled.reply.length + 8, 4);
              hdr.writeUInt32BE(2, 8);
              hdr.writeUInt32BE(0, 12);
              sock.write(Buffer.concat([hdr, handled.reply]));
              if (handled.event && (handled.event.action === 'write' || this.shouldEmitRead(node))) {
                this.hooks.send(node, {
                  _msgid: generateId(),
                  payload: handled.event.value,
                  topic: `fins/${handled.event.area}/${handled.event.address}`,
                  protocol: 'fins-tcp-server',
                  ip: sock.remoteAddress,
                  ...handled.event,
                });
              }
            }
          }
        });
      });
      return;
    }

    // UDP transport
    const bindAddr = resolveBindHost(node);
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    sock.on('error', (err) => {
      this.hooks.setStatus(node.id, { fill: 'red', shape: 'dot', text: formatServerErr(err) });
      this.hooks.emitError(node, err);
    });
    sock.on('message', (data, rinfo) => {
      if (!this.hooks.isRunning()) return;
      const handled = bank.handleFrame(data);
      if (!handled) return;
      sock.send(handled.reply, rinfo.port, rinfo.address);
      if (handled.event && (handled.event.action === 'write' || this.shouldEmitRead(node))) {
        this.hooks.send(node, {
          _msgid: generateId(),
          payload: handled.event.value,
          topic: `fins/${handled.event.area}/${handled.event.address}`,
          protocol: 'fins-udp-server',
          ip: rinfo.address,
          port: rinfo.port,
          ...handled.event,
        });
      }
    });
    sock.bind(port, bindAddr, () => {
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `fins udp :${port}` });
    });
    this.udpSockets.set(node.id, sock);
  }

  private initS7Server(node: FlowNode): void {
    const port = this.getPortOrWarn(node);
    if (port === null) return;
    const bank = new S7Bank();
    this.s7Banks.set(node.id, bank);

    this.bindTcp(node, port, 's7 iso-tcp', (sock) => {
      let acc: Buffer = Buffer.alloc(0);
      sock.on('data', (chunk) => {
        if (!this.hooks.isRunning()) return;
        acc = Buffer.concat([acc, chunk]);
        if (acc.length > MAX_BUFFER_BYTES) {
          acc = Buffer.alloc(0);
          sock.destroy();
          return;
        }
        while (acc.length >= 4) {
          if (acc[0] !== 0x03) {
            acc = Buffer.alloc(0);
            break;
          }
          const totalLen = acc.readUInt16BE(2);
          if (totalLen < 7 || totalLen > 65535) {
            acc = Buffer.alloc(0);
            break;
          }
          if (acc.length < totalLen) break;
          const packet = acc.subarray(0, totalLen);
          acc = acc.subarray(totalLen);

          const cotpType = packet[5];
          if (cotpType === 0xe0) {
            // COTP Connection Request -> respond CC (0xD0)
            const cotpBody = Buffer.from(packet.subarray(4));
            cotpBody[1] = 0xd0; // CC
            if (cotpBody.length >= 6) {
              const srcRef = cotpBody.readUInt16BE(4);
              cotpBody.writeUInt16BE(srcRef, 2); // echo dst ref
              cotpBody.writeUInt16BE(0x0001, 4); // server src ref
            }
            const tpkt = Buffer.alloc(4);
            tpkt[0] = 0x03;
            tpkt[1] = 0x00;
            tpkt.writeUInt16BE(4 + cotpBody.length, 2);
            sock.write(Buffer.concat([tpkt, cotpBody]));
            continue;
          }

          if (cotpType === 0xf0) {
            // COTP Data Transfer -> S7 PDU
            const cotpLen = packet[4];
            const s7Start = 5 + cotpLen;
            if (s7Start >= packet.length) continue;
            const s7 = packet.subarray(s7Start);
            const { reply, events } = bank.handleS7Pdu(s7);
            sock.write(reply);
            for (const ev of events) {
              if (ev.action === 'write' || this.shouldEmitRead(node)) {
                this.hooks.send(node, {
                  _msgid: generateId(),
                  payload: ev.value,
                  topic: `s7/${ev.area}${ev.area === 'DB' ? ev.dbNumber : ''}/${ev.byteOffset}`,
                  protocol: 's7-server',
                  ip: sock.remoteAddress,
                  ...ev,
                });
              }
            }
          }
        }
      });
    });
  }

  private initEipServer(node: FlowNode): void {
    const port = this.getPortOrWarn(node);
    if (port === null) return;
    const tagStore = new Map<string, Buffer>();
    const attrStore = new Map<string, Buffer>();
    this.eipTags.set(node.id, tagStore);
    this.eipAttrs.set(node.id, attrStore);
    const sessions = new Set<number>();
    const label = node.type === 'cip server' ? 'cip' : 'eip/cip';

    const wrapSendRRData = (sessionHandle: number, senderContext: Buffer, cipReply: Buffer): Buffer => {
      const cpf = Buffer.alloc(16 + cipReply.length);
      cpf.writeUInt32LE(0, 0); // interface handle
      cpf.writeUInt16LE(0, 4); // timeout
      cpf.writeUInt16LE(2, 6); // item count
      cpf.writeUInt16LE(0x0000, 8); // null address item
      cpf.writeUInt16LE(0, 10);
      cpf.writeUInt16LE(0x00b2, 12); // unconnected data item
      cpf.writeUInt16LE(cipReply.length, 14);
      cipReply.copy(cpf, 16);

      const encap = Buffer.alloc(24);
      encap.writeUInt16LE(0x006f, 0);
      encap.writeUInt16LE(cpf.length, 2);
      encap.writeUInt32LE(sessionHandle >>> 0, 4);
      encap.writeUInt32LE(0, 8);
      senderContext.copy(encap, 12, 0, 8);
      return Buffer.concat([encap, cpf]);
    };

    this.bindTcp(node, port, label, (sock) => {
      let acc: Buffer = Buffer.alloc(0);
      sock.on('data', (chunk) => {
        if (!this.hooks.isRunning()) return;
        acc = Buffer.concat([acc, chunk]);
        if (acc.length > MAX_BUFFER_BYTES) {
          acc = Buffer.alloc(0);
          sock.destroy();
          return;
        }
        while (acc.length >= 24) {
          const cmd = acc.readUInt16LE(0);
          const payloadLen = acc.readUInt16LE(2);
          if (payloadLen > 65535) {
            acc = Buffer.alloc(0);
            break;
          }
          const totalLen = 24 + payloadLen;
          if (acc.length < totalLen) break;
          const pkt = acc.subarray(0, totalLen);
          acc = acc.subarray(totalLen);

          const sessionHandle = pkt.readUInt32LE(4);
          const senderContext = Buffer.from(pkt.subarray(12, 20));

          if (cmd === 0x0065) {
            // RegisterSession
            const newHandle = (++this.sessionSeq) >>> 0;
            sessions.add(newHandle);
            const resp = Buffer.alloc(28);
            resp.writeUInt16LE(0x0065, 0);
            resp.writeUInt16LE(4, 2);
            resp.writeUInt32LE(newHandle, 4);
            resp.writeUInt32LE(0, 8);
            senderContext.copy(resp, 12, 0, 8);
            resp.writeUInt16LE(1, 24);
            resp.writeUInt16LE(0, 26);
            sock.write(resp);
            continue;
          }

          if (cmd === 0x0066) {
            // UnRegisterSession
            sessions.delete(sessionHandle);
            sock.end();
            continue;
          }

          if (cmd === 0x006f && pkt.length >= 40) {
            // SendRRData: parse CPF to find Unconnected Data Item (0x00B2)
            const itemCount = pkt.readUInt16LE(30);
            let pos = 32;
            let cipReq: Buffer | null = null;
            for (let i = 0; i < itemCount && pos + 4 <= pkt.length; i++) {
              const itemType = pkt.readUInt16LE(pos);
              const itemLen = pkt.readUInt16LE(pos + 2);
              pos += 4;
              if (pos + itemLen > pkt.length) break;
              if (itemType === 0x00b2) {
                cipReq = pkt.subarray(pos, pos + itemLen);
                break;
              }
              pos += itemLen;
            }
            if (!cipReq || cipReq.length < 2) continue;

            const service = cipReq[0];
            const pathWords = cipReq[1];
            const pathBytes = pathWords * 2;
            if (2 + pathBytes > cipReq.length) {
              sock.write(wrapSendRRData(sessionHandle, senderContext, Buffer.from([service | 0x80, 0x00, 0x04, 0x00])));
              continue;
            }
            const parsedPath = parseCipPath(cipReq.subarray(2, 2 + pathBytes), pathBytes);
            const afterPath = cipReq.subarray(2 + pathBytes);

            if (service === 0x4c && parsedPath.tag) {
              // Read Tag
              const data = tagStore.get(parsedPath.tag);
              if (!data) {
                sock.write(wrapSendRRData(sessionHandle, senderContext, Buffer.from([0xcc, 0x00, 0x04, 0x00])));
                continue;
              }
              const reply = Buffer.concat([Buffer.from([0xcc, 0x00, 0x00, 0x00]), data]);
              sock.write(wrapSendRRData(sessionHandle, senderContext, reply));
              if (this.shouldEmitRead(node)) {
                this.hooks.send(node, {
                  _msgid: generateId(),
                  payload: data.toString('hex').toUpperCase(),
                  topic: `${node.type}/${parsedPath.tag}`,
                  protocol: node.type,
                  action: 'read',
                  tag: parsedPath.tag,
                  ip: sock.remoteAddress,
                });
              }
            } else if (service === 0x4d && parsedPath.tag) {
              // Write Tag: [typeCode(2), elemCount(2), valueBytes...]
              const rawVal = afterPath.length >= 4 ? Buffer.from(afterPath.subarray(4)) : Buffer.from(afterPath);
              if (tagStore.size >= MAX_TAGS && !tagStore.has(parsedPath.tag)) {
                sock.write(wrapSendRRData(sessionHandle, senderContext, Buffer.from([0xcd, 0x00, 0x02, 0x00])));
                continue;
              }
              tagStore.set(parsedPath.tag, rawVal);
              sock.write(wrapSendRRData(sessionHandle, senderContext, Buffer.from([0xcd, 0x00, 0x00, 0x00])));
              this.hooks.send(node, {
                _msgid: generateId(),
                payload: rawVal.toString('hex').toUpperCase(),
                topic: `${node.type}/${parsedPath.tag}`,
                protocol: node.type,
                action: 'write',
                tag: parsedPath.tag,
                bytes: rawVal.length,
                ip: sock.remoteAddress,
              });
            } else if (service === 0x0e && parsedPath.classId !== undefined) {
              // Get_Attribute_Single
              const key = `${parsedPath.classId}:${parsedPath.instanceId ?? 1}:${parsedPath.attributeId ?? 0}`;
              const data = attrStore.get(key);
              if (!data) {
                sock.write(wrapSendRRData(sessionHandle, senderContext, Buffer.from([0x8e, 0x00, 0x05, 0x00])));
                continue;
              }
              sock.write(wrapSendRRData(sessionHandle, senderContext, Buffer.concat([Buffer.from([0x8e, 0x00, 0x00, 0x00]), data])));
              if (this.shouldEmitRead(node)) {
                this.hooks.send(node, {
                  _msgid: generateId(),
                  payload: data.toString('hex').toUpperCase(),
                  topic: `${node.type}/${key}`,
                  protocol: node.type,
                  action: 'read',
                  classId: parsedPath.classId,
                  instanceId: parsedPath.instanceId,
                  attributeId: parsedPath.attributeId,
                  ip: sock.remoteAddress,
                });
              }
            } else if (service === 0x10 && parsedPath.classId !== undefined) {
              // Set_Attribute_Single
              const key = `${parsedPath.classId}:${parsedPath.instanceId ?? 1}:${parsedPath.attributeId ?? 0}`;
              if (attrStore.size >= MAX_TAGS && !attrStore.has(key)) {
                sock.write(wrapSendRRData(sessionHandle, senderContext, Buffer.from([0x90, 0x00, 0x02, 0x00])));
                continue;
              }
              const rawVal = Buffer.from(afterPath);
              attrStore.set(key, rawVal);
              sock.write(wrapSendRRData(sessionHandle, senderContext, Buffer.from([0x90, 0x00, 0x00, 0x00])));
              this.hooks.send(node, {
                _msgid: generateId(),
                payload: rawVal.toString('hex').toUpperCase(),
                topic: `${node.type}/${key}`,
                protocol: node.type,
                action: 'write',
                classId: parsedPath.classId,
                instanceId: parsedPath.instanceId,
                attributeId: parsedPath.attributeId,
                ip: sock.remoteAddress,
              });
            } else {
              sock.write(wrapSendRRData(sessionHandle, senderContext, Buffer.from([service | 0x80, 0x00, 0x08, 0x00])));
            }
          }
        }
      });
    });
  }

  private initCoapServer(node: FlowNode): void {
    const port = this.getPortOrWarn(node);
    if (port === null) return;
    const resources = new Map<string, { payload: Buffer; contentFormat?: number }>();
    this.coapResources.set(node.id, resources);
    const bindAddr = resolveBindHost(node);

    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    sock.on('error', (err) => {
      this.hooks.setStatus(node.id, { fill: 'red', shape: 'dot', text: formatServerErr(err) });
      this.hooks.emitError(node, err);
    });
    sock.on('message', (data, rinfo) => {
      if (!this.hooks.isRunning()) return;
      const req = parseCoapRequest(data);
      if (!req) return;

      if (req.method === 1) {
        // GET
        const res = resources.get(req.path);
        const reply = res
          ? buildCoapReply(req.type, 2, 5, req.messageId, req.token, res.payload)
          : buildCoapReply(req.type, 4, 4, req.messageId, req.token);
        sock.send(reply, rinfo.port, rinfo.address);
        if (this.shouldEmitRead(node)) {
          this.hooks.send(node, {
            _msgid: generateId(),
            payload: res ? res.payload.toString('utf8') : null,
            topic: req.path,
            protocol: 'coap-server',
            method: 'GET',
            query: req.query,
            statusCode: res ? '2.05' : '4.04',
            ip: rinfo.address,
            port: rinfo.port,
          });
        }
      } else if (req.method === 2 || req.method === 3) {
        // POST / PUT
        const existed = resources.has(req.path);
        if (!existed && resources.size >= MAX_COAP_RESOURCES) {
          sock.send(buildCoapReply(req.type, 5, 0, req.messageId, req.token), rinfo.port, rinfo.address);
          return;
        }
        resources.set(req.path, { payload: req.payload, contentFormat: req.contentFormat });
        const detail = req.method === 2 ? (existed ? 4 : 1) : existed ? 4 : 1;
        sock.send(buildCoapReply(req.type, 2, detail, req.messageId, req.token, req.payload), rinfo.port, rinfo.address);
        const text = req.payload.toString('utf8');
        let parsed: unknown = text;
        if (req.contentFormat === 50 || text.trim().startsWith('{') || text.trim().startsWith('[')) {
          try { parsed = JSON.parse(text); } catch { /* keep utf8 */ }
        }
        this.hooks.send(node, {
          _msgid: generateId(),
          payload: parsed,
          topic: req.path,
          protocol: 'coap-server',
          method: req.method === 2 ? 'POST' : 'PUT',
          query: req.query,
          statusCode: detail === 1 ? '2.01' : '2.04',
          ip: rinfo.address,
          port: rinfo.port,
        });
      } else if (req.method === 4) {
        // DELETE
        const deleted = resources.delete(req.path);
        sock.send(
          deleted
            ? buildCoapReply(req.type, 2, 2, req.messageId, req.token)
            : buildCoapReply(req.type, 4, 4, req.messageId, req.token),
          rinfo.port,
          rinfo.address,
        );
        this.hooks.send(node, {
          _msgid: generateId(),
          payload: deleted,
          topic: req.path,
          protocol: 'coap-server',
          method: 'DELETE',
          statusCode: deleted ? '2.02' : '4.04',
          ip: rinfo.address,
          port: rinfo.port,
        });
      } else {
        sock.send(buildCoapReply(req.type, 4, 5, req.messageId, req.token), rinfo.port, rinfo.address);
      }
    });
    sock.bind(port, bindAddr, () => {
      this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `coap udp :${port}` });
    });
    this.udpSockets.set(node.id, sock);
  }

  private initCanServer(node: FlowNode): void {
    const transport = String(node.transport || 'tcp-slcan');
    const isCanopen = node.type === 'canopen server';
    const dict = new Map<string, Buffer>();
    this.canopenDicts.set(node.id, dict);
    const serverNodeId = Math.max(1, Math.min(127, Math.floor(Number(node.nodeId ?? 1) || 1)));

    if (transport === 'socketcan') {
      const iface = String(node.interface || '').trim();
      const loaded = loadOptionalPkg(['socketcan']);
      if (!iface) {
        this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set interface' });
      } else if (!loaded) {
        this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'install socketcan' });
      } else {
        this.hooks.setStatus(node.id, { fill: 'blue', shape: 'ring', text: `socketcan ${iface}` });
      }
      return;
    }

    const port = this.getPortOrWarn(node);
    if (port === null) return;
    this.bindTcp(node, port, isCanopen ? 'canopen' : 'canbus', (sock) => {
      let remainder = '';
      sock.on('data', (chunk) => {
        if (!this.hooks.isRunning()) return;
        remainder += chunk.toString('ascii');
        if (remainder.length > 65536) remainder = '';
        const lines = remainder.split(/\r?\n|\r/);
        remainder = lines.pop() || '';
        for (const line of lines) {
          const frame = parseSlcanFrame(line);
          if (!frame) continue;

          if (isCanopen && frame.id === 0x600 + serverNodeId && frame.data.length === 8) {
            const cs = frame.data[0];
            const index = frame.data.readUInt16LE(1);
            const subindex = frame.data[3];
            const key = `${index.toString(16).toUpperCase()}:${subindex}`;
            const resp = Buffer.alloc(8);
            resp.writeUInt16LE(index, 1);
            resp.writeUInt8(subindex, 3);

            if (cs === 0x40) {
              // SDO Upload (Read)
              const val = dict.get(key);
              if (!val) {
                resp[0] = 0x80; // Abort
                resp.writeUInt32LE(0x06020000, 4); // Object does not exist
              } else {
                const len = Math.min(4, val.length);
                resp[0] = len === 1 ? 0x4f : len === 2 ? 0x4b : 0x43;
                val.copy(resp, 4, 0, len);
              }
              sock.write(formatSlcanFrame(0x580 + serverNodeId, resp, false), 'ascii');
              if (this.shouldEmitRead(node)) {
                this.hooks.send(node, {
                  _msgid: generateId(),
                  payload: val ? val.toString('hex').toUpperCase() : null,
                  topic: `canopen/0x${index.toString(16).toUpperCase()}/${subindex}`,
                  protocol: 'canopen-server',
                  action: 'read',
                  index: `0x${index.toString(16).toUpperCase()}`,
                  subindex,
                });
              }
            } else if (cs === 0x2f || cs === 0x2b || cs === 0x23 || cs === 0x22) {
              // SDO Download (Write)
              const len = cs === 0x2f ? 1 : cs === 0x2b ? 2 : 4;
              const val = Buffer.from(frame.data.subarray(4, 4 + len));
              dict.set(key, val);
              resp[0] = 0x60; // Download confirm
              sock.write(formatSlcanFrame(0x580 + serverNodeId, resp, false), 'ascii');
              this.hooks.send(node, {
                _msgid: generateId(),
                payload: val.toString('hex').toUpperCase(),
                topic: `canopen/0x${index.toString(16).toUpperCase()}/${subindex}`,
                protocol: 'canopen-server',
                action: 'write',
                index: `0x${index.toString(16).toUpperCase()}`,
                subindex,
              });
            }
            continue;
          }

          this.hooks.send(node, {
            _msgid: generateId(),
            payload: {
              id: `0x${frame.id.toString(16).toUpperCase()}`,
              extended: frame.extended,
              data: frame.data.toString('hex').toUpperCase(),
              bytes: Array.from(frame.data),
            },
            topic: `${node.type}/0x${frame.id.toString(16).toUpperCase()}`,
            protocol: node.type,
            ip: sock.remoteAddress,
          });
        }
      });
    });
  }

  private initProfinetServer(node: FlowNode): void {
    const slots = new Map<string, Buffer>();
    this.profinetSlots.set(node.id, slots);
    const loaded = loadOptionalPkg(['profinet', 'node-profinet']);
    const rawPort = String(node.port || '').trim();
    if (!rawPort) {
      this.hooks.setStatus(node.id, {
        fill: 'yellow',
        shape: 'ring',
        text: loaded ? 'set UDP port' : 'set UDP port (e.g. 34964)',
      });
      return;
    }
    const port = this.getPortOrWarn(node);
    if (port === null) return;
    const bindAddr = resolveBindHost(node);
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    sock.on('error', (err) => {
      this.hooks.setStatus(node.id, { fill: 'red', shape: 'dot', text: formatServerErr(err) });
      this.hooks.emitError(node, err);
    });
    sock.on('message', (data, rinfo) => {
      if (!this.hooks.isRunning()) return;
      this.hooks.send(node, {
        _msgid: generateId(),
        payload: data.toString('hex').toUpperCase(),
        raw: data,
        topic: `profinet/${rinfo.address}:${rinfo.port}`,
        protocol: 'profinet-server',
        ip: rinfo.address,
        port: rinfo.port,
        driver: loaded?.name || 'udp-native',
      });
    });
    sock.bind(port, bindAddr, () => {
      this.hooks.setStatus(node.id, {
        fill: 'green',
        shape: 'dot',
        text: `pn udp :${port}`,
      });
    });
    this.udpSockets.set(node.id, sock);
  }

  private initProfibusServer(node: FlowNode): void {
    const serialPath = String(node.serialPort || '').trim();
    const loaded = loadOptionalPkg(['profibus', 'serialport']);
    if (!serialPath) {
      this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set serial port' });
      return;
    }
    if (!loaded) {
      this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'install profibus/serialport' });
      return;
    }
    const Ctor = resolveSerialCtor(loaded.mod);
    if (!Ctor) {
      this.hooks.setStatus(node.id, { fill: 'blue', shape: 'ring', text: `dp slave ${serialPath}` });
      return;
    }
    try {
      const sp = new Ctor(
        {
          path: serialPath,
          baudRate: Number(node.baudRate || 19200),
          dataBits: 8,
          stopBits: 1,
          parity: 'even',
        },
        (err) => {
          if (err) {
            this.hooks.setStatus(node.id, { fill: 'red', shape: 'dot', text: formatServerErr(err) });
            this.hooks.emitError(node, err);
          } else {
            this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `dp slave ${serialPath}` });
          }
        },
      );
      sp.on('data', (chunk) => {
        if (!this.hooks.isRunning() || !Buffer.isBuffer(chunk)) return;
        this.hooks.send(node, {
          _msgid: generateId(),
          payload: chunk.toString('hex').toUpperCase(),
          raw: chunk,
          topic: `profibus/${serialPath}`,
          protocol: 'profibus-server',
          stationAddress: Number(node.stationAddress ?? 2),
        });
      });
      sp.on('error', (err) => this.hooks.emitError(node, err));
      this.serialPorts.set(node.id, sp);
    } catch (err) {
      this.hooks.setStatus(node.id, { fill: 'red', shape: 'dot', text: formatServerErr(err) });
      this.hooks.emitError(node, err);
    }
  }

  private initEthercatServer(node: FlowNode): void {
    const iface = String(node.interface || '').trim();
    const loaded = loadOptionalPkg(['node-ethercat', 'soem']);
    if (!iface) {
      this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'set NIC interface' });
    } else if (!loaded) {
      this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'install node-ethercat' });
    } else {
      this.hooks.setStatus(node.id, { fill: 'blue', shape: 'ring', text: `ecat slave ${iface}` });
    }
  }

  // ======================== INCOMING MSG UPDATES ========================
  public async handleMessage(node: FlowNode, msg: Record<string, unknown>): Promise<void> {
    switch (node.type) {
      case 'modbus tcp server':
      case 'modbus rtu server': {
        const bank = this.modbusBanks.get(node.id);
        if (!bank) throw new Error('Modbus server is not running (set listen port and deploy)');
        const res = bank.applyUpdate(msg);
        this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `updated ${res.area}[${res.address}]` });
        return;
      }

      case 'slmp server':
      case 'mc protocol server': {
        const bank = this.slmpBanks.get(node.id);
        if (!bank) throw new Error('SLMP/MC server is not running (set listen port and deploy)');
        const res = bank.applyUpdate(msg);
        this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `updated ${res.device}${res.address}` });
        return;
      }

      case 'fins server': {
        const bank = this.finsBanks.get(node.id);
        if (!bank) throw new Error('FINS server is not running (set listen port and deploy)');
        const res = bank.applyUpdate(msg);
        this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `updated ${res.area}${res.address}` });
        return;
      }

      case 's7 server': {
        const bank = this.s7Banks.get(node.id);
        if (!bank) throw new Error('S7 server is not running (set listen port and deploy)');
        const res = bank.applyUpdate(msg);
        this.hooks.setStatus(node.id, {
          fill: 'green',
          shape: 'dot',
          text: `updated ${res.area}${res.area === 'DB' ? res.dbNumber : ''}.${res.byteOffset}`,
        });
        return;
      }

      case 'ethernet ip server':
      case 'cip server': {
        const tags = this.eipTags.get(node.id);
        const attrs = this.eipAttrs.get(node.id);
        if (!tags || !attrs) throw new Error('EtherNet/IP / CIP server is not running (set listen port and deploy)');
        const dataType = String(msg.dataType || 'uint16');
        const rawVal = msg.value !== undefined ? msg.value : msg.payload;
        const buf = toByteBuffer(rawVal, dataType, true);
        const tag = String(msg.tag || node.tag || '').trim();
        if (tag) {
          tags.set(tag, buf);
          this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `tag ${tag.slice(0, 18)}` });
          return;
        }
        const classId = Number(msg.classId ?? node.classId);
        const instanceId = Number(msg.instanceId ?? node.instanceId ?? 1);
        const attrId = Number(msg.attributeId ?? node.attributeId ?? 0);
        if (Number.isFinite(classId) && classId >= 0) {
          const key = `${Math.trunc(classId)}:${Math.trunc(instanceId)}:${Math.trunc(attrId)}`;
          attrs.set(key, buf);
          this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `attr ${key}` });
          return;
        }
        throw new Error('Provide msg.tag (or msg.classId/instanceId/attributeId) to seed EtherNet/IP / CIP server');
      }

      case 'coap server': {
        const resources = this.coapResources.get(node.id);
        if (!resources) throw new Error('CoAP server is not running (set listen port and deploy)');
        const resPath = String(msg.path || msg.topic || node.path || '/').trim();
        const normPath = resPath.startsWith('/') ? resPath : `/${resPath}`;
        const payload =
          typeof msg.payload === 'object' && msg.payload !== null && !Buffer.isBuffer(msg.payload)
            ? Buffer.from(JSON.stringify(msg.payload), 'utf8')
            : Buffer.isBuffer(msg.payload)
            ? msg.payload
            : Buffer.from(String(msg.payload ?? ''), 'utf8');
        if (resources.size >= MAX_COAP_RESOURCES && !resources.has(normPath)) {
          throw new Error('CoAP resource limit reached (1024)');
        }
        resources.set(normPath, { payload, contentFormat: typeof msg.contentFormat === 'number' ? msg.contentFormat : undefined });
        this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `set ${normPath.slice(0, 18)}` });
        return;
      }

      case 'canbus server':
      case 'canopen server': {
        const sockets = this.socketsByNode.get(node.id);
        if (node.type === 'canopen server' && msg.index !== undefined) {
          const dict = this.canopenDicts.get(node.id);
          if (!dict) throw new Error('CANopen server is not running');
          const index = parseInt(String(msg.index).replace(/^0x/i, ''), 16);
          const subindex = Math.max(0, Math.min(255, Math.floor(Number(msg.subindex ?? 0) || 0)));
          const dataType = String(msg.dataType || 'uint32');
          const key = `${index.toString(16).toUpperCase()}:${subindex}`;
          dict.set(key, toByteBuffer(msg.value !== undefined ? msg.value : msg.payload, dataType, true));
          this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `od 0x${key}` });
          return;
        }
        // Broadcast raw SLCAN frame to connected TCP clients
        const rawId = String(msg.canId || msg.id || node.canId || '100').replace(/^0x/i, '');
        const canId = parseInt(rawId, 16);
        if (!Number.isFinite(canId) || canId < 0) throw new Error('Invalid CAN Frame ID');
        const data = parseHexBytes(msg.payload);
        const line = formatSlcanFrame(canId, data, Boolean(msg.extended));
        if (sockets) {
          for (const s of sockets) s.write(line, 'ascii');
        }
        this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `tx 0x${canId.toString(16).toUpperCase()}` });
        return;
      }

      case 'profinet server': {
        const udp = this.udpSockets.get(node.id);
        const ip = String(msg.ip || msg.host || '').trim();
        const port = Number(msg.port || 0);
        if (!udp) throw new Error('PROFINET server UDP socket is not running');
        if (!ip || !port) {
          const slots = this.profinetSlots.get(node.id);
          const key = `${msg.slot ?? 1}:${msg.subslot ?? 1}`;
          slots?.set(key, parseHexBytes(msg.payload));
          this.hooks.setStatus(node.id, { fill: 'green', shape: 'dot', text: `slot ${key}` });
          return;
        }
        const buf = Buffer.isBuffer(msg.payload) ? msg.payload : parseHexBytes(msg.payload);
        udp.send(buf, port, ip);
        return;
      }

      case 'profibus server': {
        const sp = this.serialPorts.get(node.id);
        if (!sp) {
          this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'install profibus/serialport' });
          throw new Error('PROFIBUS server requires profibus or serialport package installed in NodeSyntaX/nodes.');
        }
        const buf = Buffer.isBuffer(msg.payload) ? msg.payload : parseHexBytes(msg.payload);
        sp.write(buf);
        return;
      }

      case 'ethercat server': {
        this.hooks.setStatus(node.id, { fill: 'yellow', shape: 'ring', text: 'install node-ethercat' });
        throw new Error('EtherCAT server requires node-ethercat or soem driver installed in NodeSyntaX/nodes.');
      }
    }
  }
}
