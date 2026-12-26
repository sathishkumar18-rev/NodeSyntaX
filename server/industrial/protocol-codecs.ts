// Pure Node.js binary encoders/decoders for industrial communication protocols.
// Zero external native dependencies, zero hardcoded hosts or mock data.

export function crc16Modbus(buf: Buffer): number {
  let crc = 0xffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      if ((crc & 1) !== 0) crc = (crc >> 1) ^ 0xa001;
      else crc >>= 1;
    }
  }
  return crc & 0xffff;
}

export function parseHexBytes(input: unknown): Buffer {
  if (Buffer.isBuffer(input)) return input;
  if (Array.isArray(input)) {
    return Buffer.from(input.map((v) => Number(v) & 0xff));
  }
  const cleaned = String(input ?? '')
    .replace(/0x/gi, '')
    .replace(/[^0-9a-fA-F]/g, '');
  if (!cleaned) return Buffer.alloc(0);
  const even = cleaned.length % 2 === 1 ? `0${cleaned}` : cleaned;
  return Buffer.from(even, 'hex');
}

export function decodeNumericRegisters(buf: Buffer, dataType: string, littleEndian = false): unknown {
  switch (dataType) {
    case 'raw':
      return buf;
    case 'hex':
      return buf.toString('hex').toUpperCase();
    case 'utf8':
      return buf.toString('utf8').replace(/\0+$/g, '');
    case 'bool':
      return buf.length > 0 ? buf[0] !== 0 : false;
    case 'uint8':
      return Array.from(buf);
    case 'int16': {
      const out: number[] = [];
      for (let i = 0; i + 1 < buf.length; i += 2) {
        out.push(littleEndian ? buf.readInt16LE(i) : buf.readInt16BE(i));
      }
      return out.length === 1 ? out[0] : out;
    }
    case 'uint16': {
      const out: number[] = [];
      for (let i = 0; i + 1 < buf.length; i += 2) {
        out.push(littleEndian ? buf.readUInt16LE(i) : buf.readUInt16BE(i));
      }
      return out.length === 1 ? out[0] : out;
    }
    case 'int32': {
      const out: number[] = [];
      for (let i = 0; i + 3 < buf.length; i += 4) {
        out.push(littleEndian ? buf.readInt32LE(i) : buf.readInt32BE(i));
      }
      return out.length === 1 ? out[0] : out;
    }
    case 'uint32': {
      const out: number[] = [];
      for (let i = 0; i + 3 < buf.length; i += 4) {
        out.push(littleEndian ? buf.readUInt32LE(i) : buf.readUInt32BE(i));
      }
      return out.length === 1 ? out[0] : out;
    }
    case 'float32': {
      const out: number[] = [];
      for (let i = 0; i + 3 < buf.length; i += 4) {
        out.push(littleEndian ? buf.readFloatLE(i) : buf.readFloatBE(i));
      }
      return out.length === 1 ? out[0] : out;
    }
    default: {
      const out: number[] = [];
      for (let i = 0; i + 1 < buf.length; i += 2) {
        out.push(littleEndian ? buf.readUInt16LE(i) : buf.readUInt16BE(i));
      }
      return out.length === 1 ? out[0] : out;
    }
  }
}

export function encodeRegisters(value: unknown, dataType: string, littleEndian = false): Buffer {
  if (Buffer.isBuffer(value)) return value;
  if (dataType === 'hex') return parseHexBytes(value);
  if (dataType === 'utf8') return Buffer.from(String(value ?? ''), 'utf8');
  const arr = Array.isArray(value) ? value : [value];
  if (dataType === 'int16' || dataType === 'uint16' || dataType === 'raw') {
    const buf = Buffer.alloc(arr.length * 2);
    arr.forEach((v, i) => {
      const n = Number(v) || 0;
      if (dataType === 'int16') {
        littleEndian ? buf.writeInt16LE(n, i * 2) : buf.writeInt16BE(n, i * 2);
      } else {
        littleEndian ? buf.writeUInt16LE(n & 0xffff, i * 2) : buf.writeUInt16BE(n & 0xffff, i * 2);
      }
    });
    return buf;
  }
  if (dataType === 'int32' || dataType === 'uint32' || dataType === 'float32') {
    const buf = Buffer.alloc(arr.length * 4);
    arr.forEach((v, i) => {
      const n = Number(v) || 0;
      if (dataType === 'float32') {
        littleEndian ? buf.writeFloatLE(n, i * 4) : buf.writeFloatBE(n, i * 4);
      } else if (dataType === 'int32') {
        littleEndian ? buf.writeInt32LE(n, i * 4) : buf.writeInt32BE(n, i * 4);
      } else {
        littleEndian ? buf.writeUInt32LE(n >>> 0, i * 4) : buf.writeUInt32BE(n >>> 0, i * 4);
      }
    });
    return buf;
  }
  const buf = Buffer.alloc(arr.length * 2);
  arr.forEach((v, i) => {
    const n = Number(v) || 0;
    littleEndian ? buf.writeUInt16LE(n & 0xffff, i * 2) : buf.writeUInt16BE(n & 0xffff, i * 2);
  });
  return buf;
}

// ======================== MODBUS TCP & RTU ========================
export function buildModbusPdu(
  fc: number,
  address: number,
  quantity: number,
  value: unknown,
  dataType: string,
): Buffer {
  const addr = Math.max(0, Math.min(65535, Math.floor(address)));
  const qty = Math.max(1, Math.min(125, Math.floor(quantity)));
  if (fc === 1 || fc === 2 || fc === 3 || fc === 4) {
    const pdu = Buffer.alloc(5);
    pdu.writeUInt8(fc, 0);
    pdu.writeUInt16BE(addr, 1);
    pdu.writeUInt16BE(qty, 3);
    return pdu;
  }
  if (fc === 5) {
    const on = value === true || value === 1 || value === '1' || value === 'true';
    const pdu = Buffer.alloc(5);
    pdu.writeUInt8(5, 0);
    pdu.writeUInt16BE(addr, 1);
    pdu.writeUInt16BE(on ? 0xff00 : 0x0000, 3);
    return pdu;
  }
  if (fc === 6) {
    const pdu = Buffer.alloc(5);
    pdu.writeUInt8(6, 0);
    pdu.writeUInt16BE(addr, 1);
    pdu.writeUInt16BE((Number(value) || 0) & 0xffff, 3);
    return pdu;
  }
  if (fc === 15) {
    const bools = Array.isArray(value)
      ? value.map((v) => v === true || v === 1 || v === '1' || v === 'true')
      : [value === true || value === 1 || value === '1' || value === 'true'];
    if (bools.length === 0 || bools.length > 1968) {
      throw new Error(`Modbus FC15 coil count must be 1–1968 (got ${bools.length})`);
    }
    const byteCount = Math.ceil(bools.length / 8);
    const pdu = Buffer.alloc(6 + byteCount);
    pdu.writeUInt8(15, 0);
    pdu.writeUInt16BE(addr, 1);
    pdu.writeUInt16BE(bools.length, 3);
    pdu.writeUInt8(byteCount, 5);
    bools.forEach((b, i) => {
      if (b) pdu[6 + Math.floor(i / 8)] |= 1 << (i % 8);
    });
    return pdu;
  }
  if (fc === 16) {
    const regBuf = encodeRegisters(value, dataType === 'bool' ? 'uint16' : dataType, false);
    const padded = regBuf.length % 2 === 1 ? Buffer.concat([regBuf, Buffer.alloc(1)]) : regBuf;
    const regCount = padded.length / 2;
    if (regCount === 0 || regCount > 123) {
      throw new Error(`Modbus FC16 register count must be 1–123 (got ${regCount})`);
    }
    const pdu = Buffer.alloc(6 + padded.length);
    pdu.writeUInt8(16, 0);
    pdu.writeUInt16BE(addr, 1);
    pdu.writeUInt16BE(regCount, 3);
    pdu.writeUInt8(padded.length, 5);
    padded.copy(pdu, 6);
    return pdu;
  }
  throw new Error(`Unsupported Modbus function code: FC${fc}`);
}

export function wrapModbusTcp(txId: number, unitId: number, pdu: Buffer): Buffer {
  const mbap = Buffer.alloc(7);
  mbap.writeUInt16BE(txId & 0xffff, 0);
  mbap.writeUInt16BE(0, 2);
  mbap.writeUInt16BE(pdu.length + 1, 4);
  mbap.writeUInt8(unitId & 0xff, 6);
  return Buffer.concat([mbap, pdu]);
}

export function wrapModbusRtu(unitId: number, pdu: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from([unitId & 0xff]), pdu]);
  const crc = crc16Modbus(body);
  const crcBuf = Buffer.alloc(2);
  crcBuf.writeUInt16LE(crc, 0);
  return Buffer.concat([body, crcBuf]);
}

export function parseModbusPduResponse(pdu: Buffer, quantity: number, dataType: string): unknown {
  if (pdu.length < 2) throw new Error('Truncated Modbus response');
  const fc = pdu.readUInt8(0);
  if ((fc & 0x80) !== 0) {
    throw new Error(`Modbus exception code 0x${pdu.readUInt8(1).toString(16).padStart(2, '0')} (FC${fc & 0x7f})`);
  }
  if (fc === 1 || fc === 2) {
    const byteCount = pdu.readUInt8(1);
    const data = pdu.subarray(2, 2 + byteCount);
    const bits: boolean[] = [];
    for (let i = 0; i < quantity; i++) {
      bits.push(((data[Math.floor(i / 8)] || 0) & (1 << (i % 8))) !== 0);
    }
    return bits.length === 1 ? bits[0] : bits;
  }
  if (fc === 3 || fc === 4) {
    const byteCount = pdu.readUInt8(1);
    const data = pdu.subarray(2, 2 + byteCount);
    return decodeNumericRegisters(data, dataType, false);
  }
  if (fc === 5 || fc === 6 || fc === 15 || fc === 16) {
    return {
      functionCode: fc,
      address: pdu.length >= 3 ? pdu.readUInt16BE(1) : undefined,
      valueOrCount: pdu.length >= 5 ? pdu.readUInt16BE(3) : undefined,
      ok: true,
    };
  }
  return pdu;
}

// ======================== MITSUBISHI SLMP / MC 3E ========================
const SLMP_DEVICE_CODES: Record<string, { bin: number; ascii: string; bit: boolean }> = {
  D: { bin: 0xa8, ascii: 'D*', bit: false },
  W: { bin: 0xb4, ascii: 'W*', bit: false },
  R: { bin: 0xaf, ascii: 'R*', bit: false },
  ZR: { bin: 0xb0, ascii: 'ZR', bit: false },
  M: { bin: 0x90, ascii: 'M*', bit: true },
  X: { bin: 0x9c, ascii: 'X*', bit: true },
  Y: { bin: 0x9d, ascii: 'Y*', bit: true },
  B: { bin: 0xa0, ascii: 'B*', bit: true },
  L: { bin: 0x92, ascii: 'L*', bit: true },
  SM: { bin: 0x91, ascii: 'SM', bit: true },
  SD: { bin: 0xa9, ascii: 'SD', bit: false },
};

export interface SlmpRequestOptions {
  frame: '3e-bin' | '3e-ascii';
  action: 'read' | 'write';
  networkNo: number;
  pcNo: number;
  ioNo: number;
  stationNo: number;
  device: string;
  address: number;
  points: number;
  value?: unknown;
  dataType: string;
  timer?: number;
}

export function buildSlmp3EFrame(opts: SlmpRequestOptions): Buffer {
  const dev = SLMP_DEVICE_CODES[opts.device.toUpperCase()];
  if (!dev) {
    throw new Error(`Unsupported SLMP/MC device code: ${opts.device}`);
  }
  const timer = opts.timer ?? 0x0010;
  const isBit = dev.bit;
  const cmd = opts.action === 'write' ? 0x1401 : 0x0401;
  const sub = isBit ? 0x0001 : 0x0000;
  const pts = Math.max(1, Math.min(960, Math.floor(opts.points || 1)));
  const addr = Math.max(0, Math.floor(opts.address || 0));

  if (opts.frame === '3e-ascii') {
    const hdr =
      '5000' +
      (opts.networkNo & 0xff).toString(16).padStart(2, '0').toUpperCase() +
      (opts.pcNo & 0xff).toString(16).padStart(2, '0').toUpperCase() +
      (opts.ioNo & 0xffff).toString(16).padStart(4, '0').toUpperCase() +
      (opts.stationNo & 0xff).toString(16).padStart(2, '0').toUpperCase();
    let payload =
      (timer & 0xffff).toString(16).padStart(4, '0').toUpperCase() +
      cmd.toString(16).padStart(4, '0').toUpperCase() +
      sub.toString(16).padStart(4, '0').toUpperCase() +
      dev.ascii +
      addr.toString(10).padStart(6, '0') +
      pts.toString(16).padStart(4, '0').toUpperCase();
    if (opts.action === 'write') {
      if (isBit) {
        const arr = Array.isArray(opts.value) ? opts.value : [opts.value];
        payload += arr.map((v) => (v ? '1' : '0')).join('');
      } else {
        const wBuf = encodeRegisters(opts.value, opts.dataType, false);
        payload += wBuf.toString('hex').toUpperCase();
      }
    }
    const lenHex = payload.length.toString(16).padStart(4, '0').toUpperCase();
    return Buffer.from(hdr + lenHex + payload, 'ascii');
  }

  // 3E Binary
  const bodyParts: Buffer[] = [];
  const cmdBuf = Buffer.alloc(12);
  cmdBuf.writeUInt16LE(timer, 0);
  cmdBuf.writeUInt16LE(cmd, 2);
  cmdBuf.writeUInt16LE(sub, 4);
  cmdBuf.writeUInt8(addr & 0xff, 6);
  cmdBuf.writeUInt8((addr >> 8) & 0xff, 7);
  cmdBuf.writeUInt8((addr >> 16) & 0xff, 8);
  cmdBuf.writeUInt8(dev.bin, 9);
  cmdBuf.writeUInt16LE(pts, 10);
  bodyParts.push(cmdBuf);

  if (opts.action === 'write') {
    if (isBit) {
      const arr = Array.isArray(opts.value) ? opts.value : [opts.value];
      const bitBytes = Buffer.alloc(Math.ceil(arr.length / 2));
      arr.forEach((v, i) => {
        const bit = v ? 1 : 0;
        if (i % 2 === 0) bitBytes[Math.floor(i / 2)] |= bit << 4;
        else bitBytes[Math.floor(i / 2)] |= bit;
      });
      bodyParts.push(bitBytes);
    } else {
      bodyParts.push(encodeRegisters(opts.value, opts.dataType, true));
    }
  }

  const body = Buffer.concat(bodyParts);
  const header = Buffer.alloc(11);
  header.writeUInt8(0x50, 0);
  header.writeUInt8(0x00, 1);
  header.writeUInt8(opts.networkNo & 0xff, 2);
  header.writeUInt8(opts.pcNo & 0xff, 3);
  header.writeUInt16LE(opts.ioNo & 0xffff, 4);
  header.writeUInt8(opts.stationNo & 0xff, 6);
  header.writeUInt16LE(body.length, 7);
  return Buffer.concat([header.subarray(0, 9), body]);
}

export function parseSlmp3EResponse(
  buf: Buffer,
  frame: '3e-bin' | '3e-ascii',
  device: string,
  dataType: string,
): unknown {
  const dev = SLMP_DEVICE_CODES[device.toUpperCase()];
  if (frame === '3e-ascii') {
    const text = buf.toString('ascii');
    if (text.length < 22) throw new Error('Truncated SLMP ASCII response');
    const endCodeHex = text.slice(18, 22);
    const endCode = parseInt(endCodeHex, 16);
    if (!Number.isFinite(endCode)) {
      throw new Error(`Invalid SLMP ASCII endCode "${endCodeHex}"`);
    }
    if (endCode !== 0) throw new Error(`SLMP error endCode 0x${endCode.toString(16).padStart(4, '0')}`);
    const dataHex = text.slice(22);
    if (!dataHex) return { ok: true, endCode: 0 };
    if (dev?.bit) return dataHex.split('').map((c) => c !== '0');
    return decodeNumericRegisters(Buffer.from(dataHex, 'hex'), dataType, false);
  }
  if (buf.length < 11) throw new Error('Truncated SLMP binary response');
  const endCode = buf.readUInt16LE(9);
  if (endCode !== 0) throw new Error(`SLMP error endCode 0x${endCode.toString(16).padStart(4, '0')}`);
  const data = buf.subarray(11);
  if (data.length === 0) return { ok: true, endCode: 0 };
  if (dev?.bit) {
    const bits: boolean[] = [];
    for (const byte of data) {
      bits.push(((byte >> 4) & 1) === 1);
      bits.push((byte & 1) === 1);
    }
    return bits;
  }
  return decodeNumericRegisters(data, dataType, true);
}

// ======================== OMRON FINS TCP/UDP ========================
const FINS_AREA_CODES: Record<string, { word: number; bit: number }> = {
  DM: { word: 0x82, bit: 0x02 },
  CIO: { word: 0xb0, bit: 0x30 },
  WR: { word: 0xb1, bit: 0x31 },
  HR: { word: 0xb2, bit: 0x32 },
  AR: { word: 0xb3, bit: 0x33 },
};

export function buildFinsTcpHandshake(clientNodeAddr = 0): Buffer {
  const buf = Buffer.alloc(20);
  buf.write('FINS', 0, 'ascii');
  buf.writeUInt32BE(12, 4);
  buf.writeUInt32BE(0, 8); // command: client node address send
  buf.writeUInt32BE(0, 12);
  buf.writeUInt32BE(clientNodeAddr & 0xff, 16);
  return buf;
}

export function wrapFinsTcp(frame: Buffer): Buffer {
  const hdr = Buffer.alloc(16);
  hdr.write('FINS', 0, 'ascii');
  hdr.writeUInt32BE(frame.length + 8, 4);
  hdr.writeUInt32BE(2, 8); // command: FINS frame send
  hdr.writeUInt32BE(0, 12);
  return Buffer.concat([hdr, frame]);
}

export function buildFinsCommand(opts: {
  action: 'read' | 'write';
  dna: number;
  da1: number;
  da2: number;
  sna: number;
  sa1: number;
  sa2: number;
  sid: number;
  area: string;
  address: number;
  bitOffset: number;
  points: number;
  value?: unknown;
  dataType: string;
}): Buffer {
  const areaEntry = FINS_AREA_CODES[opts.area.toUpperCase()];
  if (!areaEntry) throw new Error(`Unsupported FINS area: ${opts.area}`);
  const isBit = opts.dataType === 'bool';
  const hdr = Buffer.from([
    0x80, 0x00, 0x02,
    opts.dna & 0xff, opts.da1 & 0xff, opts.da2 & 0xff,
    opts.sna & 0xff, opts.sa1 & 0xff, opts.sa2 & 0xff,
    opts.sid & 0xff,
  ]);
  const cmd = opts.action === 'write' ? [0x01, 0x02] : [0x01, 0x01];
  const body = Buffer.alloc(8);
  body.writeUInt8(cmd[0], 0);
  body.writeUInt8(cmd[1], 1);
  body.writeUInt8(isBit ? areaEntry.bit : areaEntry.word, 2);
  body.writeUInt16BE(opts.address & 0xffff, 3);
  body.writeUInt8(isBit ? opts.bitOffset & 0x0f : 0, 5);
  body.writeUInt16BE(Math.max(1, opts.points || 1) & 0xffff, 6);

  if (opts.action === 'write') {
    const valBuf = isBit
      ? Buffer.from(
          (Array.isArray(opts.value) ? opts.value : [opts.value]).map((v) =>
            v === true || v === 1 || v === '1' || String(v).toLowerCase() === 'true' ? 1 : 0,
          ),
        )
      : encodeRegisters(opts.value, opts.dataType, false);
    return Buffer.concat([hdr, body, valBuf]);
  }
  return Buffer.concat([hdr, body]);
}

export function parseFinsResponse(buf: Buffer, dataType: string): unknown {
  if (buf.length < 14) throw new Error('Truncated FINS response');
  const mres = buf.readUInt8(12);
  const sres = buf.readUInt8(13);
  if (mres !== 0 || sres !== 0) {
    throw new Error(`FINS error code 0x${mres.toString(16).padStart(2, '0')}${sres.toString(16).padStart(2, '0')}`);
  }
  const data = buf.subarray(14);
  if (data.length === 0) return { ok: true };
  return decodeNumericRegisters(data, dataType, false);
}

// ======================== SIEMENS S7 (ISO-on-TCP RFC1006) ========================
function wrapTpktCotp(payload: Buffer): Buffer {
  const cotp = Buffer.from([0x02, 0xf0, 0x80]);
  const totalLen = 4 + cotp.length + payload.length;
  const tpkt = Buffer.alloc(4);
  tpkt.writeUInt8(0x03, 0);
  tpkt.writeUInt8(0x00, 1);
  tpkt.writeUInt16BE(totalLen, 2);
  return Buffer.concat([tpkt, cotp, payload]);
}

export function buildS7CotpCr(rack: number, slot: number): Buffer {
  const destTsap = 0x0100 | ((rack & 0x07) << 5) | (slot & 0x1f);
  const cotp = Buffer.alloc(18);
  cotp.writeUInt8(17, 0); // length indicator
  cotp.writeUInt8(0xe0, 1); // CR
  cotp.writeUInt16BE(0x0000, 2);
  cotp.writeUInt16BE(0x0001, 4);
  cotp.writeUInt8(0x00, 6);
  // TPDU size param
  cotp.writeUInt8(0xc0, 7); cotp.writeUInt8(0x01, 8); cotp.writeUInt8(0x0a, 9);
  // src TSAP
  cotp.writeUInt8(0xc1, 10); cotp.writeUInt8(0x02, 11); cotp.writeUInt16BE(0x0100, 12);
  // dst TSAP
  cotp.writeUInt8(0xc2, 14); cotp.writeUInt8(0x02, 15); cotp.writeUInt16BE(destTsap, 16);
  const tpkt = Buffer.alloc(4);
  tpkt.writeUInt8(0x03, 0); tpkt.writeUInt8(0x00, 1);
  tpkt.writeUInt16BE(4 + cotp.length, 2);
  return Buffer.concat([tpkt, cotp]);
}

export function buildS7SetupComm(pduRef = 1): Buffer {
  const s7 = Buffer.from([
    0x32, 0x01, 0x00, 0x00,
    (pduRef >> 8) & 0xff, pduRef & 0xff,
    0x00, 0x08, 0x00, 0x00,
    0xf0, 0x00, 0x00, 0x01, 0x00, 0x01, 0x01, 0xe0,
  ]);
  return wrapTpktCotp(s7);
}

const S7_AREA_CODES: Record<string, number> = {
  I: 0x81, E: 0x81,
  Q: 0x82, A: 0x82,
  M: 0x83,
  DB: 0x84,
};

function s7ByteSize(dataType: string, count: number): number {
  switch (dataType) {
    case 'bool':
    case 'uint8':
      return Math.max(1, count);
    case 'int16':
    case 'uint16':
      return Math.max(2, count * 2);
    case 'int32':
    case 'uint32':
    case 'float32':
      return Math.max(4, count * 4);
    default:
      return Math.max(1, count);
  }
}

export function buildS7ReadWrite(opts: {
  action: 'read' | 'write';
  pduRef: number;
  area: string;
  dbNumber: number;
  byteOffset: number;
  bitOffset: number;
  length: number;
  dataType: string;
  value?: unknown;
}): Buffer {
  const areaCode = S7_AREA_CODES[opts.area.toUpperCase()];
  if (!areaCode) throw new Error(`Unsupported S7 area: ${opts.area}`);
  const isBit = opts.dataType === 'bool';
  const transportSize = isBit ? 0x01 : 0x02;
  const byteLen = isBit ? 1 : s7ByteSize(opts.dataType, opts.length || 1);
  const bitAddr = opts.byteOffset * 8 + (isBit ? opts.bitOffset & 7 : 0);

  const param = Buffer.alloc(14);
  param.writeUInt8(opts.action === 'write' ? 0x05 : 0x04, 0);
  param.writeUInt8(0x01, 1); // item count
  param.writeUInt8(0x12, 2); // var spec
  param.writeUInt8(0x0a, 3); // length of remaining address spec
  param.writeUInt8(0x10, 4); // syntax id: S7ANY
  param.writeUInt8(transportSize, 5);
  param.writeUInt16BE(isBit ? 1 : byteLen, 6);
  param.writeUInt16BE(areaCode === 0x84 ? opts.dbNumber : 0, 8);
  param.writeUInt8(areaCode, 10);
  param.writeUInt8((bitAddr >> 16) & 0xff, 11);
  param.writeUInt8((bitAddr >> 8) & 0xff, 12);
  param.writeUInt8(bitAddr & 0xff, 13);

  let dataPart = Buffer.alloc(0);
  if (opts.action === 'write') {
    const rawVal = isBit
      ? Buffer.from([opts.value ? 1 : 0])
      : encodeRegisters(opts.value, opts.dataType, false);
    const dataHdr = Buffer.alloc(4);
    dataHdr.writeUInt8(0x00, 0);
    dataHdr.writeUInt8(isBit ? 0x03 : 0x04, 1); // bit or byte/word/dword
    dataHdr.writeUInt16BE(isBit ? 1 : rawVal.length * 8, 2);
    dataPart = Buffer.concat([dataHdr, rawVal]);
  }

  const s7Hdr = Buffer.alloc(10);
  s7Hdr.writeUInt8(0x32, 0);
  s7Hdr.writeUInt8(0x01, 1); // Job
  s7Hdr.writeUInt16BE(0x0000, 2);
  s7Hdr.writeUInt16BE(opts.pduRef & 0xffff, 4);
  s7Hdr.writeUInt16BE(param.length, 6);
  s7Hdr.writeUInt16BE(dataPart.length, 8);
  return wrapTpktCotp(Buffer.concat([s7Hdr, param, dataPart]));
}

export function parseS7Response(buf: Buffer, dataType: string): unknown {
  if (buf.length < 19) throw new Error('Truncated S7 response');
  const errClass = buf.readUInt8(17);
  const errCode = buf.readUInt8(18);
  if (errClass !== 0 || errCode !== 0) {
    throw new Error(`S7 header error class=0x${errClass.toString(16)} code=0x${errCode.toString(16)}`);
  }
  const paramLen = buf.readUInt16BE(13);
  const dataOffset = 19 + paramLen;
  if (buf.length <= dataOffset) return { ok: true };
  const retCode = buf.readUInt8(dataOffset);
  if (retCode !== 0xff) {
    throw new Error(`S7 item error return code 0x${retCode.toString(16)}`);
  }
  if (buf.length < dataOffset + 4) return { ok: true };
  const transport = buf.readUInt8(dataOffset + 1);
  const rawLen = buf.readUInt16BE(dataOffset + 2);
  const byteLen = transport === 0x04 || transport === 0x03 ? Math.ceil(rawLen / 8) : rawLen;
  const payload = buf.subarray(dataOffset + 4, dataOffset + 4 + byteLen);
  return decodeNumericRegisters(payload, dataType, false);
}

// ======================== ETHERNET/IP & CIP ========================
export function buildEipRegisterSession(): Buffer {
  const buf = Buffer.alloc(28);
  buf.writeUInt16LE(0x0065, 0); // RegisterSession
  buf.writeUInt16LE(4, 2); // length
  buf.writeUInt32LE(0, 4); // session handle
  buf.writeUInt32LE(0, 8); // status
  buf.writeUInt16LE(1, 24); // protocol version
  buf.writeUInt16LE(0, 26); // options flags
  return buf;
}

export function buildCipAnsiTagPath(tag: string): Buffer {
  const parts = tag.split('.').filter(Boolean);
  const segs: Buffer[] = [];
  for (const part of parts) {
    const raw = Buffer.from(part, 'ascii');
    const pad = raw.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
    const hdr = Buffer.from([0x91, raw.length]);
    segs.push(Buffer.concat([hdr, raw, pad]));
  }
  return Buffer.concat(segs);
}

export function buildCipClassPath(classId: number, instanceId: number, attributeId?: number): Buffer {
  const bytes: number[] = [];
  if (classId <= 0xff) bytes.push(0x20, classId);
  else bytes.push(0x21, 0x00, classId & 0xff, (classId >> 8) & 0xff);
  if (instanceId <= 0xff) bytes.push(0x24, instanceId);
  else bytes.push(0x25, 0x00, instanceId & 0xff, (instanceId >> 8) & 0xff);
  if (attributeId !== undefined) {
    if (attributeId <= 0xff) bytes.push(0x30, attributeId);
    else bytes.push(0x31, 0x00, attributeId & 0xff, (attributeId >> 8) & 0xff);
  }
  return Buffer.from(bytes);
}

export function buildEipSendRRData(sessionHandle: number, cipRequest: Buffer): Buffer {
  const cpf = Buffer.alloc(16 + cipRequest.length);
  cpf.writeUInt32LE(0, 0); // interface handle = CIP
  cpf.writeUInt16LE(5, 4); // timeout seconds
  cpf.writeUInt16LE(2, 6); // item count = 2
  cpf.writeUInt16LE(0x0000, 8); // null address item
  cpf.writeUInt16LE(0, 10);
  cpf.writeUInt16LE(0x00b2, 12); // unconnected data item
  cpf.writeUInt16LE(cipRequest.length, 14);
  cipRequest.copy(cpf, 16);

  const encap = Buffer.alloc(24);
  encap.writeUInt16LE(0x006f, 0); // SendRRData
  encap.writeUInt16LE(cpf.length, 2);
  encap.writeUInt32LE(sessionHandle >>> 0, 4);
  return Buffer.concat([encap, cpf]);
}

export function parseEipCipResponse(buf: Buffer, dataType: string): unknown {
  if (buf.length < 24) throw new Error('Truncated EtherNet/IP response');
  const status = buf.readUInt32LE(8);
  if (status !== 0) throw new Error(`EtherNet/IP encapsulation status 0x${status.toString(16)}`);
  // Skip 24-byte encap + 6-byte interface/timeout + 2-byte count + 4-byte null addr + 4-byte data item header = 40
  if (buf.length < 44) return { ok: true };
  const cipStatus = buf.readUInt8(42);
  const addStatusLen = buf.readUInt8(43);
  if (cipStatus !== 0) throw new Error(`CIP general status 0x${cipStatus.toString(16).padStart(2, '0')}`);
  const data = buf.subarray(44 + addStatusLen * 2);
  if (data.length === 0) return { ok: true };
  return decodeNumericRegisters(data, dataType, true);
}

// ======================== COAP (RFC 7252 UDP) ========================
const COAP_METHODS: Record<string, number> = {
  GET: 1,
  POST: 2,
  PUT: 3,
  DELETE: 4,
};

function encodeCoapOption(delta: number, value: Buffer): Buffer {
  const nibble = (v: number): { code: number; ext: Buffer } => {
    if (v < 13) return { code: v, ext: Buffer.alloc(0) };
    if (v < 269) return { code: 13, ext: Buffer.from([v - 13]) };
    const e = Buffer.alloc(2);
    e.writeUInt16BE(v - 269, 0);
    return { code: 14, ext: e };
  };
  const d = nibble(delta);
  const l = nibble(value.length);
  return Buffer.concat([Buffer.from([(d.code << 4) | l.code]), d.ext, l.ext, value]);
}

export function buildCoapPacket(opts: {
  method: string;
  confirmable: boolean;
  messageId: number;
  path: string;
  payload?: Buffer;
  contentFormat?: number;
}): Buffer {
  const ver = 1;
  const type = opts.confirmable ? 0 : 1; // CON=0, NON=1
  const code = COAP_METHODS[opts.method.toUpperCase()] || 1;
  const token = Buffer.from([(opts.messageId >> 8) & 0xff, opts.messageId & 0xff]);
  const hdr = Buffer.alloc(4);
  hdr.writeUInt8((ver << 6) | (type << 4) | token.length, 0);
  hdr.writeUInt8(code, 1);
  hdr.writeUInt16BE(opts.messageId & 0xffff, 2);

  const parts: Buffer[] = [hdr, token];
  const segments = opts.path.replace(/^\/+/, '').split('?')[0].split('/').filter(Boolean);
  let lastOptNum = 0;
  for (const seg of segments) {
    const optNum = 11; // Uri-Path
    parts.push(encodeCoapOption(optNum - lastOptNum, Buffer.from(seg, 'utf8')));
    lastOptNum = optNum;
  }
  if (opts.contentFormat !== undefined) {
    const optNum = 12; // Content-Format
    const cf = opts.contentFormat === 0 ? Buffer.alloc(0) : Buffer.from([opts.contentFormat & 0xff]);
    parts.push(encodeCoapOption(optNum - lastOptNum, cf));
    lastOptNum = optNum;
  }
  const queryStr = opts.path.includes('?') ? opts.path.split('?')[1] : '';
  if (queryStr) {
    for (const q of queryStr.split('&').filter(Boolean)) {
      const optNum = 15; // Uri-Query
      parts.push(encodeCoapOption(optNum - lastOptNum, Buffer.from(q, 'utf8')));
      lastOptNum = optNum;
    }
  }
  if (opts.payload && opts.payload.length > 0) {
    parts.push(Buffer.from([0xff]), opts.payload);
  }
  return Buffer.concat(parts);
}

export function parseCoapResponse(buf: Buffer): { code: string; payload: string } {
  if (buf.length < 4) throw new Error('Truncated CoAP response');
  const tkl = buf.readUInt8(0) & 0x0f;
  if (tkl > 8 || 4 + tkl > buf.length) {
    throw new Error(`Invalid CoAP token length (${tkl})`);
  }
  const codeByte = buf.readUInt8(1);
  const code = `${codeByte >> 5}.${String(codeByte & 0x1f).padStart(2, '0')}`;
  const markerIdx = buf.indexOf(0xff, 4 + tkl);
  const payload = markerIdx >= 0 ? buf.subarray(markerIdx + 1).toString('utf8') : '';
  return { code, payload };
}

// ======================== SLCAN (CANbus / CANopen over TCP) ========================
export function formatSlcanFrame(id: number, data: Buffer, extended = false): string {
  const dlc = Math.min(8, data.length);
  const slice = data.subarray(0, dlc);
  const hexData = slice.toString('hex').toUpperCase();
  if (extended) {
    return `T${(id >>> 0).toString(16).padStart(8, '0').toUpperCase()}${dlc}${hexData}\r`;
  }
  return `t${(id & 0x7ff).toString(16).padStart(3, '0').toUpperCase()}${dlc}${hexData}\r`;
}

export function parseSlcanFrame(line: string): { id: number; extended: boolean; data: Buffer } | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  if (trimmed[0] === 't' && trimmed.length >= 5) {
    const id = parseInt(trimmed.slice(1, 4), 16);
    const dlc = parseInt(trimmed[4], 16);
    if (!Number.isFinite(id) || !Number.isFinite(dlc) || dlc < 0 || dlc > 8) return null;
    if (trimmed.length < 5 + dlc * 2) return null;
    const data = Buffer.from(trimmed.slice(5, 5 + dlc * 2), 'hex');
    if (data.length !== dlc) return null;
    return { id, extended: false, data };
  }
  if (trimmed[0] === 'T' && trimmed.length >= 10) {
    const id = parseInt(trimmed.slice(1, 9), 16);
    const dlc = parseInt(trimmed[9], 16);
    if (!Number.isFinite(id) || !Number.isFinite(dlc) || dlc < 0 || dlc > 8) return null;
    if (trimmed.length < 10 + dlc * 2) return null;
    const data = Buffer.from(trimmed.slice(10, 10 + dlc * 2), 'hex');
    if (data.length !== dlc) return null;
    return { id, extended: true, data };
  }
  return null;
}

export function buildCanopenSdoFrame(opts: {
  nodeId: number;
  action: 'read' | 'write';
  index: number;
  subindex: number;
  dataType: string;
  value?: unknown;
}): { cobId: number; data: Buffer } {
  const cobId = 0x600 + (opts.nodeId & 0x7f);
  const data = Buffer.alloc(8);
  data.writeUInt16LE(opts.index & 0xffff, 1);
  data.writeUInt8(opts.subindex & 0xff, 3);
  if (opts.action === 'read') {
    data.writeUInt8(0x40, 0);
  } else {
    const valBuf = encodeRegisters(opts.value, opts.dataType, true);
    const len = Math.min(4, valBuf.length);
    const cs = len === 1 ? 0x2f : len === 2 ? 0x2b : 0x23;
    data.writeUInt8(cs, 0);
    valBuf.copy(data, 4, 0, len);
  }
  return { cobId, data };
}
