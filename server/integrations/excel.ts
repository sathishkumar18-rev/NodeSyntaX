import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import type { FlowNode } from '../../src/types/flow.ts';
import { ensureWorkspaceDirs, resolveNodeFilePath } from '../persistence.ts';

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
  const raw = opts && opts[key] !== undefined ? opts[key] : msg[key] !== undefined ? msg[key] : node[key];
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

function resolveExcelPath(rawPath: string): string {
  return resolveNodeFilePath(rawPath);
}

function colLettersToIndex(letters: string): number {
  let idx = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    idx = idx * 26 + (upper.charCodeAt(i) - 64);
  }
  return idx;
}

function parseCellRef(ref: string): { col: number; row: number } | null {
  const m = /^([A-Za-z]+)(\d+)$/.exec(ref.trim());
  if (!m) return null;
  return { col: colLettersToIndex(m[1]), row: Number(m[2]) };
}

function parseRange(rangeStr: string): { c1: number; r1: number; c2: number; r2: number } | null {
  const trimmed = rangeStr.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(':');
  if (parts.length !== 2) return null;
  const a = parseCellRef(parts[0]);
  const b = parseCellRef(parts[1]);
  if (!a || !b) return null;
  return {
    c1: Math.min(a.col, b.col),
    r1: Math.min(a.row, b.row),
    c2: Math.max(a.col, b.col),
    r2: Math.max(a.row, b.row),
  };
}

function unwrapCellValue(val: ExcelJS.CellValue, includeFormulaResult: boolean): unknown {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object') {
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text).join('');
    }
    if ('text' in val && 'hyperlink' in val) {
      return val.text;
    }
    if ('result' in val) {
      return includeFormulaResult
        ? unwrapCellValue(val.result as ExcelJS.CellValue, true)
        : (val as { formula?: string }).formula ?? val.result;
    }
    if ('error' in val) {
      return String(val.error);
    }
    return JSON.stringify(val);
  }
  return val;
}

function sanitizeSheetName(name: string): string {
  // Excel sheet names cannot contain \ / ? * [ ] : and max length is 31
  const cleaned = name.replace(/[\\/?*[\]:]/g, '_').trim().slice(0, 31);
  return cleaned || 'Sheet1';
}

function autoFitColumns(ws: ExcelJS.Worksheet): void {
  ws.columns.forEach((col) => {
    let maxLen = 10;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const s = cell.value === null || cell.value === undefined ? '' : String(unwrapCellValue(cell.value, true) ?? '');
      const longestLine = s.split('\n').reduce((m, l) => Math.max(m, l.length), 0);
      if (longestLine + 3 > maxLen) maxLen = Math.min(54, longestLine + 3);
    });
    col.width = maxLen;
  });
}

function parseColumnDefs(raw: unknown): Array<{ header: string; key: string; width?: number }> | null {
  if (!raw) return null;
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(parsed)) return null;
  const cols: Array<{ header: string; key: string; width?: number }> = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const key = String(obj.key || obj.header || '').trim();
    if (!key) continue;
    cols.push({
      header: String(obj.header || key),
      key,
      width: Number.isFinite(Number(obj.width)) ? Number(obj.width) : undefined,
    });
  }
  return cols.length > 0 ? cols : null;
}

function populateSheet(
  ws: ExcelJS.Worksheet,
  data: unknown,
  opts: {
    append: boolean;
    includeHeader: boolean;
    freezeHeader: boolean;
    autoWidth: boolean;
    columnDefs: Array<{ header: string; key: string; width?: number }> | null;
  },
): number {
  const rows = Array.isArray(data) ? data : [data];
  if (rows.length === 0) return 0;

  const isArrayOfArrays = rows.every((r) => Array.isArray(r));
  const isArrayOfPrimitives = rows.every((r) => r === null || typeof r !== 'object');
  const hasExistingRows = ws.rowCount > 0;
  let written = 0;

  if (isArrayOfArrays) {
    for (const r of rows as unknown[][]) {
      ws.addRow(r);
      written++;
    }
  } else if (isArrayOfPrimitives) {
    if (!opts.append && opts.includeHeader && !hasExistingRows) {
      ws.addRow(['value']);
    }
    for (const v of rows) {
      ws.addRow([v]);
      written++;
    }
  } else {
    const objects: Array<Record<string, unknown>> = rows.map((r) =>
      r && typeof r === 'object' && !Array.isArray(r) ? (r as Record<string, unknown>) : { value: r },
    );

    // Derive column keys from explicit definitions, existing header row (append), or union of object keys
    let keys: string[] = [];
    let headers: string[] = [];
    if (opts.columnDefs) {
      keys = opts.columnDefs.map((c) => c.key);
      headers = opts.columnDefs.map((c) => c.header);
    } else if (opts.append && hasExistingRows) {
      const firstRow = ws.getRow(1);
      firstRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        const h = String(unwrapCellValue(cell.value, true) ?? '').trim();
        if (h) keys[colNumber - 1] = h;
      });
      keys = keys.filter(Boolean);
      headers = keys;
    } else {
      const keySet = new Set<string>();
      for (const obj of objects) {
        for (const k of Object.keys(obj)) keySet.add(k);
      }
      keys = Array.from(keySet);
      headers = keys;
    }

    if (opts.includeHeader && !(opts.append && hasExistingRows)) {
      ws.addRow(headers);
    }

    if (opts.columnDefs) {
      opts.columnDefs.forEach((c, idx) => {
        if (c.width) {
          ws.getColumn(idx + 1).width = c.width;
        }
      });
    }

    for (const obj of objects) {
      const rowVals = keys.map((k) => {
        const v = obj[k];
        if (v !== null && typeof v === 'object' && !(v instanceof Date)) {
          return JSON.stringify(v);
        }
        return v ?? null;
      });
      ws.addRow(rowVals);
      written++;
    }
  }

  // Style and freeze header row cleanly when present
  if (opts.includeHeader && opts.freezeHeader && !opts.append && ws.rowCount > 0) {
    const headerRow = ws.getRow(1);
    headerRow.font = { bold: true };
    headerRow.eachCell((cell) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE5E7EB' },
      };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FF9CA3AF' } },
      };
    });
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  }

  if (opts.autoWidth && !opts.columnDefs) {
    autoFitColumns(ws);
  }

  return written;
}

export async function executeExcelWrite(
  node: FlowNode,
  msg: Record<string, unknown>,
  filenameOverride?: string,
): Promise<{ outMsg: Record<string, unknown>; statusText: string }> {
  ensureWorkspaceDirs();
  const outputMode = resolveOpt(node, msg, 'outputMode', 'file').toLowerCase();
  const rawFilename = (filenameOverride ?? resolveOpt(node, msg, 'filename')).trim();
  const formatOpt = resolveOpt(node, msg, 'format', 'xlsx').toLowerCase();
  const ext = formatOpt === 'csv' || rawFilename.toLowerCase().endsWith('.csv') ? 'csv' : 'xlsx';
  const mode = resolveOpt(node, msg, 'mode', 'overwrite').toLowerCase();
  const sheetNameRaw =
    resolveOpt(node, msg, 'sheet') ||
    (typeof msg.topic === 'string' && msg.topic.trim() ? msg.topic.trim() : '') ||
    'Sheet1';
  const includeHeader = resolveBool(node, msg, 'includeHeader', true);
  const autoWidth = resolveBool(node, msg, 'autoWidth', true);
  const freezeHeader = resolveBool(node, msg, 'freezeHeader', true);
  const columnDefs = parseColumnDefs(
    msg.options && typeof msg.options === 'object' && (msg.options as Record<string, unknown>).columns !== undefined
      ? (msg.options as Record<string, unknown>).columns
      : node.columns,
  );

  const needsFile = outputMode === 'file' || outputMode === 'both';
  const resolvedPath = needsFile ? resolveExcelPath(rawFilename) : '';

  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  workbook.modified = new Date();

  const canLoadExisting =
    needsFile &&
    (mode === 'append' || mode === 'replacesheet') &&
    fs.existsSync(resolvedPath);

  if (canLoadExisting) {
    if (ext === 'csv') {
      await workbook.csv.readFile(resolvedPath);
    } else {
      await workbook.xlsx.readFile(resolvedPath);
    }
  }

  const payload = msg.payload;
  const isMultiSheetObject =
    ext === 'xlsx' &&
    payload !== null &&
    typeof payload === 'object' &&
    !Array.isArray(payload) &&
    Object.values(payload as Record<string, unknown>).length > 0 &&
    Object.values(payload as Record<string, unknown>).every((v) => Array.isArray(v));

  let totalRows = 0;
  const sheetNames: string[] = [];

  if (isMultiSheetObject) {
    for (const [rawKey, sheetRows] of Object.entries(payload as Record<string, unknown[]>)) {
      const sName = sanitizeSheetName(rawKey);
      let ws = workbook.getWorksheet(sName);
      if (ws && mode === 'replacesheet') {
        workbook.removeWorksheet(ws.id);
        ws = undefined;
      }
      if (!ws) ws = workbook.addWorksheet(sName);
      totalRows += populateSheet(ws, sheetRows, {
        append: mode === 'append' && canLoadExisting,
        includeHeader,
        freezeHeader,
        autoWidth,
        columnDefs,
      });
      sheetNames.push(sName);
    }
  } else {
    const sName = sanitizeSheetName(sheetNameRaw);
    let ws = workbook.getWorksheet(sName) || (ext === 'csv' ? workbook.worksheets[0] : undefined);
    if (ws && mode === 'replacesheet') {
      workbook.removeWorksheet(ws.id);
      ws = undefined;
    }
    if (!ws) ws = workbook.addWorksheet(sName);
    totalRows += populateSheet(ws, payload ?? [], {
      append: mode === 'append' && canLoadExisting,
      includeHeader,
      freezeHeader,
      autoWidth,
      columnDefs,
    });
    sheetNames.push(ws.name);
  }

  if (needsFile) {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    if (ext === 'csv') {
      await workbook.csv.writeFile(resolvedPath);
    } else {
      await workbook.xlsx.writeFile(resolvedPath);
    }
  }

  let outBuffer: Buffer | undefined;
  if (outputMode === 'buffer' || outputMode === 'both') {
    const ab = ext === 'csv' ? await workbook.csv.writeBuffer() : await workbook.xlsx.writeBuffer();
    outBuffer = Buffer.from(ab as ArrayBuffer);
  }

  const outMsg: Record<string, unknown> = {
    ...msg,
    filename: needsFile ? resolvedPath : rawFilename || undefined,
    format: ext,
    sheets: sheetNames,
    rowCount: totalRows,
    payload: outBuffer !== undefined ? outBuffer : msg.payload,
  };

  const label =
    outputMode === 'buffer'
      ? `buf (${totalRows} rows)`
      : `wrote ${totalRows} rows`;
  return { outMsg, statusText: label };
}

function readWorksheet(
  ws: ExcelJS.Worksheet,
  opts: {
    headerRow: number;
    outputFormat: 'objects' | 'arrays';
    rangeStr: string;
    skipEmpty: boolean;
    includeFormulaResult: boolean;
  },
): { rows: unknown[]; headers: string[] } {
  const parsedRange = opts.rangeStr ? parseRange(opts.rangeStr) : null;
  if (opts.rangeStr && !parsedRange) {
    throw new Error(`Invalid cell range "${opts.rangeStr}" (use e.g. A1:D20)`);
  }

  const r1 = parsedRange ? parsedRange.r1 : 1;
  const r2 = parsedRange ? Math.min(parsedRange.r2, ws.rowCount) : ws.rowCount;
  const c1 = parsedRange ? parsedRange.c1 : 1;
  const c2 = parsedRange ? parsedRange.c2 : ws.columnCount;

  if (r2 < r1 || c2 < c1 || ws.rowCount === 0) {
    return { rows: [], headers: [] };
  }

  const headers: string[] = [];
  let startDataRow = r1;

  if (opts.headerRow > 0 && opts.outputFormat === 'objects') {
    const hRowIdx = parsedRange ? Math.max(r1, opts.headerRow) : opts.headerRow;
    const hRow = ws.getRow(hRowIdx);
    for (let c = c1; c <= c2; c++) {
      const raw = unwrapCellValue(hRow.getCell(c).value, opts.includeFormulaResult);
      const label = raw !== null && raw !== undefined && String(raw).trim() !== '' ? String(raw).trim() : `col_${c}`;
      headers.push(label);
    }
    startDataRow = hRowIdx + 1;
  }

  const rows: unknown[] = [];
  for (let r = startDataRow; r <= r2; r++) {
    const row = ws.getRow(r);
    const values: unknown[] = [];
    let hasValue = false;
    for (let c = c1; c <= c2; c++) {
      const v = unwrapCellValue(row.getCell(c).value, opts.includeFormulaResult);
      if (v !== null && v !== undefined && v !== '') hasValue = true;
      values.push(v);
    }
    if (opts.skipEmpty && !hasValue) continue;

    if (opts.outputFormat === 'objects' && headers.length > 0) {
      const obj: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        obj[h] = values[idx] ?? null;
      });
      rows.push(obj);
    } else {
      rows.push(values);
    }
  }

  return { rows, headers };
}

export async function executeExcelRead(
  node: FlowNode,
  msg: Record<string, unknown>,
  filenameOverride?: string,
): Promise<{ outMsg: Record<string, unknown>; statusText: string }> {
  ensureWorkspaceDirs();
  const rawFilename = (filenameOverride ?? resolveOpt(node, msg, 'filename')).trim();
  const formatOpt = resolveOpt(node, msg, 'format', 'auto').toLowerCase();
  const sheetQuery = resolveOpt(node, msg, 'sheet');
  const rangeStr = resolveOpt(node, msg, 'range');
  const headerRow = resolveNum(node, msg, 'headerRow', 1) ?? 1;
  const outputFormatRaw = resolveOpt(node, msg, 'outputFormat', 'objects').toLowerCase();
  const outputFormat: 'objects' | 'arrays' = outputFormatRaw === 'arrays' ? 'arrays' : 'objects';
  const readAllSheets = outputFormatRaw === 'sheets' || sheetQuery === '*';
  const skipEmpty = resolveBool(node, msg, 'skipEmpty', true);
  const includeFormulaResult = resolveBool(node, msg, 'includeFormulaResult', true);

  const workbook = new ExcelJS.Workbook();
  let sourceName = '';
  let ext: 'xlsx' | 'csv';

  if (Buffer.isBuffer(msg.payload)) {
    ext = formatOpt === 'csv' || rawFilename.toLowerCase().endsWith('.csv') ? 'csv' : 'xlsx';
    if (ext === 'csv') {
      const { Readable } = await import('node:stream');
      await workbook.csv.read(Readable.from(msg.payload));
    } else {
      // Cast cleanly for ExcelJS Buffer type across Node 22 @types/node
      await workbook.xlsx.load(msg.payload as unknown as ExcelJS.Buffer);
    }
    sourceName = rawFilename || '(buffer)';
  } else {
    const resolvedPath = resolveExcelPath(rawFilename);
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`File not found: ${rawFilename}`);
    }
    ext =
      formatOpt === 'csv' || (formatOpt === 'auto' && resolvedPath.toLowerCase().endsWith('.csv'))
        ? 'csv'
        : 'xlsx';
    if (ext === 'csv') {
      await workbook.csv.readFile(resolvedPath);
    } else {
      await workbook.xlsx.readFile(resolvedPath);
    }
    sourceName = resolvedPath;
  }

  const allSheetNames = workbook.worksheets.map((ws) => ws.name);
  if (allSheetNames.length === 0) {
    throw new Error('Workbook contains no sheets');
  }

  if (readAllSheets) {
    const payloadObj: Record<string, unknown[]> = {};
    let totalRows = 0;
    for (const ws of workbook.worksheets) {
      const { rows } = readWorksheet(ws, {
        headerRow,
        outputFormat,
        rangeStr,
        skipEmpty,
        includeFormulaResult,
      });
      payloadObj[ws.name] = rows;
      totalRows += rows.length;
    }
    return {
      outMsg: {
        ...msg,
        filename: sourceName,
        format: ext,
        sheets: allSheetNames,
        rowCount: totalRows,
        payload: payloadObj,
      },
      statusText: `${totalRows} rows (${allSheetNames.length} sheets)`,
    };
  }

  let targetWs: ExcelJS.Worksheet | undefined;
  if (!sheetQuery) {
    targetWs = workbook.worksheets[0];
  } else if (/^\d+$/.test(sheetQuery)) {
    const idx = Number(sheetQuery) - 1;
    targetWs = workbook.worksheets[idx];
  } else {
    targetWs = workbook.getWorksheet(sheetQuery);
  }

  if (!targetWs) {
    throw new Error(`Sheet "${sheetQuery}" not found (available: ${allSheetNames.join(', ')})`);
  }

  const { rows, headers } = readWorksheet(targetWs, {
    headerRow,
    outputFormat,
    rangeStr,
    skipEmpty,
    includeFormulaResult,
  });

  return {
    outMsg: {
      ...msg,
      filename: sourceName,
      format: ext,
      sheet: targetWs.name,
      sheets: allSheetNames,
      headers,
      rowCount: rows.length,
      payload: rows,
    },
    statusText: `${rows.length} rows`,
  };
}
