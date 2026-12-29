import {
  AlertTriangle,
  ArrowUpDown,
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Info,
  Minus,
  Plus,
  Search,
  Send,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { DashboardFormFieldItem, DashboardOptionItem } from '../types/flow';

function safeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val);
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

/* ==================== TABLE ==================== */
export interface TableWidgetCardProps {
  title: string;
  data: unknown;
  columns?: string[];
  pageSize?: number;
  searchable?: boolean;
  showExport?: boolean;
  height?: number;
  accentColor?: string;
  rowHeightClass?: string;
  onRowClick?: (row: Record<string, unknown>, index: number) => void;
}

export function TableWidgetCard({
  title,
  data,
  columns: configuredCols,
  pageSize = 10,
  searchable = true,
  showExport = true,
  height = 280,
  accentColor,
  rowHeightClass = '',
  onRowClick,
}: TableWidgetCardProps) {
  const [query, setQuery] = useState('');
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(0);

  const rows = useMemo<Array<Record<string, unknown>>>(() => {
    if (Array.isArray(data)) {
      return data.map((item) =>
        item && typeof item === 'object' && !Array.isArray(item)
          ? (item as Record<string, unknown>)
          : { value: item },
      );
    }
    if (data && typeof data === 'object') {
      return [data as Record<string, unknown>];
    }
    return [];
  }, [data]);

  const columns = useMemo<string[]>(() => {
    if (configuredCols && configuredCols.length > 0) return configuredCols;
    const keys = new Set<string>();
    rows.slice(0, 50).forEach((r) => {
      Object.keys(r).forEach((k) => keys.add(k));
    });
    return Array.from(keys);
  }, [configuredCols, rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = q
      ? rows.filter((r) =>
          columns.some((c) => formatCellValue(r[c]).toLowerCase().includes(q)),
        )
      : rows;
    if (sortCol) {
      list = [...list].sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        const an = Number(av);
        const bn = Number(bv);
        let cmp = 0;
        if (av !== '' && bv !== '' && av !== null && bv !== null && !Number.isNaN(an) && !Number.isNaN(bn)) {
          cmp = an - bn;
        } else {
          cmp = formatCellValue(av).localeCompare(formatCellValue(bv));
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return list;
  }, [rows, columns, query, sortCol, sortDir]);

  const safePageSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(filtered.length / safePageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const pageRows = filtered.slice(currentPage * safePageSize, (currentPage + 1) * safePageSize);

  const toggleSort = (col: string) => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
    setPage(0);
  };

  const handleExportCsv = () => {
    if (!columns.length || !filtered.length) return;
    const header = columns.map(safeCsvCell).join(',');
    const body = filtered.map((r) => columns.map((c) => safeCsvCell(r[c])).join(',')).join('\n');
    const blob = new Blob([`${header}\n${body}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(title || 'table').replace(/[^a-zA-Z0-9_-]+/g, '_')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div
      className={`p-4 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col gap-2.5 h-full ${rowHeightClass}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">{title}</span>
          <span className="text-[10px] font-mono text-[var(--wf-text-subtle)]">
            {filtered.length} rows
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {searchable && (
            <div className="relative">
              <Search className="w-3 h-3 text-[var(--wf-text-subtle)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
                placeholder="eg: (filter rows...)"
                className="h-7 pl-6 pr-2 w-36 rounded-[3px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[11px] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic focus:outline-none focus:border-[var(--wf-terminal)]"
              />
            </div>
          )}
          {showExport && (
            <button
              type="button"
              disabled={!filtered.length}
              onClick={handleExportCsv}
              title="Export table to CSV"
              className="h-7 px-2 inline-flex items-center gap-1 rounded-[3px] border border-[var(--wf-border-strong)] bg-[var(--wf-surface-subtle)] text-[10.5px] font-medium text-[var(--wf-text)] hover:border-[var(--wf-terminal)] disabled:opacity-40"
            >
              <Download className="w-3 h-3" />
              <span>CSV</span>
            </button>
          )}
        </div>
      </div>

      <div
        className="overflow-auto wf-scroll rounded-[3px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] flex-1"
        style={{ maxHeight: Math.max(120, height) }}
      >
        {columns.length === 0 || rows.length === 0 ? (
          <div className="h-full min-h-[90px] flex items-center justify-center text-xs text-[var(--wf-text-subtle)] px-4 text-center">
            Waiting for array data (eg: [{'{'} tag: "T1", value: 24.5, unit: "°C" {'}'}])
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-[11.5px]">
            <thead className="sticky top-0 bg-[var(--wf-surface-subtle)] z-10">
              <tr>
                {columns.map((col) => (
                  <th
                    key={col}
                    onClick={() => toggleSort(col)}
                    className="px-2.5 py-2 border-b border-[var(--wf-border)] font-mono text-[10px] uppercase tracking-wider text-[var(--wf-text-subtle)] cursor-pointer hover:text-[var(--wf-text)] select-none whitespace-nowrap"
                  >
                    <span className="inline-flex items-center gap-1">
                      <span>{col}</span>
                      <ArrowUpDown
                        className="w-2.5 h-2.5"
                        style={sortCol === col ? { color: accentColor || 'var(--wf-terminal)' } : undefined}
                      />
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--wf-border)]">
              {pageRows.map((row, rIdx) => (
                <tr
                  key={currentPage * safePageSize + rIdx}
                  onClick={() => onRowClick?.(row, currentPage * safePageSize + rIdx)}
                  className={
                    onRowClick
                      ? 'cursor-pointer hover:bg-[var(--wf-surface)] transition-colors'
                      : 'hover:bg-[var(--wf-surface)]/50'
                  }
                >
                  {columns.map((col) => (
                    <td
                      key={col}
                      className="px-2.5 py-1.5 font-mono text-[var(--wf-text)] whitespace-nowrap max-w-[260px] truncate"
                      title={formatCellValue(row[col])}
                    >
                      {formatCellValue(row[col])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-[10.5px] font-mono text-[var(--wf-text-subtle)]">
          <span>
            Page {currentPage + 1} / {totalPages}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentPage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="w-6 h-6 inline-flex items-center justify-center rounded-[2px] border border-[var(--wf-border)] hover:border-[var(--wf-terminal)] disabled:opacity-35"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="w-6 h-6 inline-flex items-center justify-center rounded-[2px] border border-[var(--wf-border)] hover:border-[var(--wf-terminal)] disabled:opacity-35"
              aria-label="Next page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==================== FORM ==================== */
export interface FormWidgetCardProps {
  title: string;
  fields: DashboardFormFieldItem[];
  value?: unknown;
  submitLabel?: string;
  cancelLabel?: string;
  accentColor?: string;
  rowHeightClass?: string;
  onSubmit: (data: Record<string, unknown>) => void;
}

export function FormWidgetCard({
  title,
  fields,
  value,
  submitLabel = 'Submit',
  cancelLabel = 'Reset',
  accentColor,
  rowHeightClass = '',
  onSubmit,
}: FormWidgetCardProps) {
  const buildDefaults = (incoming?: unknown): Record<string, unknown> => {
    const src = incoming && typeof incoming === 'object' && !Array.isArray(incoming)
      ? (incoming as Record<string, unknown>)
      : {};
    const next: Record<string, unknown> = {};
    for (const f of fields) {
      if (f.name in src) {
        next[f.name] = src[f.name];
      } else if (f.type === 'checkbox') {
        next[f.name] = f.defaultValue === 'true';
      } else if (f.type === 'select' && f.options?.length) {
        next[f.name] = f.defaultValue || f.options[0];
      } else {
        next[f.name] = f.defaultValue ?? '';
      }
    }
    return next;
  };

  const [formState, setFormState] = useState<Record<string, unknown>>(() => buildDefaults(value));
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);

  useEffect(() => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      setFormState(buildDefaults(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const handleReset = () => {
    setFormState(buildDefaults());
    setSubmittedAt(null);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const out: Record<string, unknown> = {};
        for (const f of fields) {
          const raw = formState[f.name];
          if (f.type === 'number') {
            out[f.name] = raw === '' || raw === undefined ? null : Number(raw);
          } else if (f.type === 'checkbox') {
            out[f.name] = Boolean(raw);
          } else {
            out[f.name] = raw ?? '';
          }
        }
        onSubmit(out);
        setSubmittedAt(new Date().toLocaleTimeString());
      }}
      className={`p-4 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col gap-3 h-full ${rowHeightClass}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">{title}</span>
        {submittedAt && (
          <span className="text-[10px] font-mono text-[var(--wf-terminal)]">Sent {submittedAt}</span>
        )}
      </div>

      {fields.length === 0 ? (
        <div className="text-xs text-[var(--wf-text-subtle)] py-4 text-center">
          No fields defined. Add fields as <code>Label | key | type | required</code>.
        </div>
      ) : (
        <div className="space-y-2.5 flex-1">
          {fields.map((f) => {
            const val = formState[f.name];
            if (f.type === 'checkbox') {
              return (
                <label key={f.name} className="flex items-center gap-2 text-xs text-[var(--wf-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={(e) => setFormState((s) => ({ ...s, [f.name]: e.target.checked }))}
                    className="rounded accent-[var(--wf-terminal)]"
                  />
                  <span>
                    {f.label}
                    {f.required && <span className="text-red-400 ml-0.5">*</span>}
                  </span>
                </label>
              );
            }
            return (
              <div key={f.name} className="space-y-1">
                <label className="block text-[11px] font-medium text-[var(--wf-text-muted)]">
                  {f.label}
                  {f.required && <span className="text-red-400 ml-0.5">*</span>}
                </label>
                {f.type === 'select' ? (
                  <select
                    required={f.required}
                    value={String(val ?? '')}
                    onChange={(e) => setFormState((s) => ({ ...s, [f.name]: e.target.value }))}
                    className="w-full h-8 px-2.5 rounded-[3px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-xs text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                  >
                    {(f.options || []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : f.type === 'textarea' ? (
                  <textarea
                    required={f.required}
                    rows={3}
                    value={String(val ?? '')}
                    placeholder={f.placeholder || `eg: (${f.label.toLowerCase()})`}
                    onChange={(e) => setFormState((s) => ({ ...s, [f.name]: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-[3px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-xs text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic focus:outline-none focus:border-[var(--wf-terminal)]"
                  />
                ) : (
                  <input
                    type={f.type}
                    required={f.required}
                    value={val === undefined || val === null ? '' : String(val)}
                    placeholder={f.placeholder || `eg: (${f.type === 'number' ? '42' : f.label.toLowerCase()})`}
                    onChange={(e) => setFormState((s) => ({ ...s, [f.name]: e.target.value }))}
                    className="w-full h-8 px-2.5 rounded-[3px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-xs text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic focus:outline-none focus:border-[var(--wf-terminal)]"
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={handleReset}
          className="h-8 px-3 rounded-[3px] border border-[var(--wf-border-strong)] bg-[var(--wf-surface-subtle)] text-xs font-medium text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]"
        >
          {cancelLabel}
        </button>
        <button
          type="submit"
          disabled={fields.length === 0}
          className="h-8 px-4 inline-flex items-center gap-1.5 rounded-[3px] text-xs font-semibold text-white bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] disabled:opacity-40"
          style={accentColor ? { backgroundColor: accentColor } : undefined}
        >
          <Send className="w-3 h-3" />
          <span>{submitLabel}</span>
        </button>
      </div>
    </form>
  );
}

/* ==================== DROPDOWN ==================== */
export function DropdownWidgetCard({
  title,
  options,
  value,
  placeholder = 'Choose option...',
  accentColor,
  rowHeightClass = '',
  onChange,
}: {
  title: string;
  options: DashboardOptionItem[];
  value: unknown;
  placeholder?: string;
  accentColor?: string;
  rowHeightClass?: string;
  onChange: (val: string) => void;
}) {
  const current = value === null || value === undefined ? '' : String(value);
  return (
    <div
      className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${rowHeightClass}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">{title}</span>
        {current && (
          <span
            className="text-[10.5px] font-mono font-semibold truncate max-w-[120px]"
            style={{ color: accentColor || 'var(--wf-terminal)' }}
          >
            {current}
          </span>
        )}
      </div>
      <select
        value={current}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-9 px-2.5 rounded-[3px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-xs text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
      >
        <option value="">{placeholder}</option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/* ==================== NUMERIC STEPPER ==================== */
export function NumericWidgetCard({
  title,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = '',
  accentColor,
  rowHeightClass = '',
  onChange,
}: {
  title: string;
  value: unknown;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  accentColor?: string;
  rowHeightClass?: string;
  onChange: (val: number) => void;
}) {
  const num = Number(value);
  const current = !Number.isNaN(num) && value !== null && value !== undefined ? num : min;
  const clamp = (n: number) => {
    const rounded = Math.round(n * 10000) / 10000;
    return Math.max(min, Math.min(max, rounded));
  };
  return (
    <div
      className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${rowHeightClass}`}
    >
      <div className="flex items-center justify-between gap-2 text-xs text-[var(--wf-text-muted)]">
        <span className="font-medium truncate">{title}</span>
        <span className="text-[10px] font-mono text-[var(--wf-text-subtle)]">
          {min}–{max}{unit}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(clamp(current - step))}
          className="w-9 h-9 inline-flex items-center justify-center rounded-[3px] border border-[var(--wf-border-strong)] bg-[var(--wf-surface-subtle)] text-[var(--wf-text)] hover:border-[var(--wf-terminal)]"
          aria-label="Decrease"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <input
          type="number"
          value={current}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (!Number.isNaN(next)) onChange(clamp(next));
          }}
          className="flex-1 min-w-0 h-9 px-2 text-center font-mono text-sm font-semibold rounded-[3px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
          style={accentColor ? { color: accentColor } : undefined}
        />
        <button
          type="button"
          onClick={() => onChange(clamp(current + step))}
          className="w-9 h-9 inline-flex items-center justify-center rounded-[3px] border border-[var(--wf-border-strong)] bg-[var(--wf-surface-subtle)] text-[var(--wf-text)] hover:border-[var(--wf-terminal)]"
          aria-label="Increase"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

/* ==================== SLIDER ==================== */
export function SliderWidgetCard({
  title,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = '',
  accentColor,
  rowHeightClass = '',
  onChange,
}: {
  title: string;
  value: unknown;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  accentColor?: string;
  rowHeightClass?: string;
  onChange: (val: number) => void;
}) {
  const num = Number(value);
  const current = !Number.isNaN(num) && value !== null && value !== undefined ? num : min;
  return (
    <div
      className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${rowHeightClass}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">{title}</span>
        <span className="text-xs font-mono font-semibold text-[var(--wf-text)] tabular-nums">
          {current}{unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.max(min, Math.min(max, current))}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full cursor-pointer"
        style={{ accentColor: accentColor || '#0d9488' }}
      />
      <div className="flex justify-between text-[10px] font-mono text-[var(--wf-text-subtle)]">
        <span>{min}{unit}</span>
        <span>{max}{unit}</span>
      </div>
    </div>
  );
}

/* ==================== TEXT INPUT ==================== */
export function TextInputWidgetCard({
  title,
  value,
  inputType = 'text',
  placeholder = 'Enter value...',
  accentColor,
  rowHeightClass = '',
  onSubmit,
}: {
  title: string;
  value: unknown;
  inputType?: string;
  placeholder?: string;
  accentColor?: string;
  rowHeightClass?: string;
  onSubmit: (val: unknown) => void;
}) {
  const [draft, setDraft] = useState(value === null || value === undefined ? '' : String(value));
  useEffect(() => {
    setDraft(value === null || value === undefined ? '' : String(value));
  }, [value]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(inputType === 'number' ? Number(draft) : draft);
      }}
      className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${rowHeightClass}`}
    >
      <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">{title}</span>
      <div className="flex items-center gap-2">
        <input
          type={inputType}
          value={draft}
          placeholder={`eg: (${placeholder})`}
          onChange={(e) => setDraft(e.target.value)}
          className="flex-1 min-w-0 h-9 px-2.5 rounded-[3px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-xs text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic focus:outline-none focus:border-[var(--wf-terminal)]"
        />
        <button
          type="submit"
          className="w-9 h-9 inline-flex items-center justify-center rounded-[3px] text-white bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] shrink-0"
          style={accentColor ? { backgroundColor: accentColor } : undefined}
          title="Send value"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </div>
    </form>
  );
}

/* ==================== DATE PICKER ==================== */
export function DatePickerWidgetCard({
  title,
  value,
  rowHeightClass = '',
  onChange,
}: {
  title: string;
  value: unknown;
  rowHeightClass?: string;
  onChange: (val: string) => void;
}) {
  const current = typeof value === 'string' ? value.slice(0, 10) : '';
  return (
    <div
      className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${rowHeightClass}`}
    >
      <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">{title}</span>
      <input
        type="date"
        value={current}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-9 px-2.5 rounded-[3px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] font-mono text-xs text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
      />
    </div>
  );
}

/* ==================== COLOUR PICKER ==================== */
export function ColorPickerWidgetCard({
  title,
  value,
  rowHeightClass = '',
  onChange,
}: {
  title: string;
  value: unknown;
  rowHeightClass?: string;
  onChange: (val: string) => void;
}) {
  const color = typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#1de982';
  return (
    <div
      className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex items-center justify-between gap-4 h-full ${rowHeightClass}`}
    >
      <div className="min-w-0">
        <div className="text-xs font-medium text-[var(--wf-text-muted)] truncate">{title}</div>
        <div className="text-xs font-mono font-semibold text-[var(--wf-text)] mt-1">{color.toUpperCase()}</div>
      </div>
      <input
        type="color"
        value={color}
        onChange={(e) => onChange(e.target.value)}
        aria-label={title}
        className="w-12 h-9 rounded-[3px] border border-[var(--wf-border-strong)] bg-transparent cursor-pointer shrink-0"
      />
    </div>
  );
}

/* ==================== BUTTON GROUP ==================== */
export function ButtonGroupWidgetCard({
  title,
  options,
  value,
  accentColor,
  rowHeightClass = '',
  onChange,
}: {
  title: string;
  options: DashboardOptionItem[];
  value: unknown;
  accentColor?: string;
  rowHeightClass?: string;
  onChange: (val: string) => void;
}) {
  const current = value === null || value === undefined ? '' : String(value);
  return (
    <div
      className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${rowHeightClass}`}
    >
      <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">{title}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = opt.value === current;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`flex-1 min-w-[60px] h-9 px-3 rounded-[3px] border text-xs font-semibold transition-all ${
                active
                  ? 'text-white border-transparent shadow-xs'
                  : 'border-[var(--wf-border-strong)] bg-[var(--wf-surface-subtle)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
              }`}
              style={active ? { backgroundColor: accentColor || '#0d9488' } : undefined}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ==================== NOTIFICATION / BANNER ==================== */
export function NotificationWidgetCard({
  title,
  message,
  caption,
  severity = 'info',
  updatedAt,
  rowHeightClass = '',
}: {
  title: string;
  message: unknown;
  caption?: string;
  severity?: 'info' | 'success' | 'warning' | 'error';
  updatedAt?: string;
  rowHeightClass?: string;
}) {
  const [dismissedAt, setDismissedAt] = useState<string | null>(null);
  const dismissed = Boolean(updatedAt && dismissedAt === updatedAt);

  const palette = {
    info: { border: 'border-sky-500/60', bg: 'bg-sky-500/10', text: 'text-sky-300', icon: <Info className="w-4 h-4 text-sky-400 shrink-0" /> },
    success: { border: 'border-emerald-500/60', bg: 'bg-emerald-500/10', text: 'text-emerald-300', icon: <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> },
    warning: { border: 'border-amber-500/60', bg: 'bg-amber-500/10', text: 'text-amber-300', icon: <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" /> },
    error: { border: 'border-red-500/70', bg: 'bg-red-500/15', text: 'text-red-300', icon: <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" /> },
  }[severity];

  const text =
    message === null || message === undefined || message === ''
      ? 'No active notifications.'
      : typeof message === 'object'
      ? JSON.stringify(message)
      : String(message);

  return (
    <div
      className={`p-4 rounded-lg border ${dismissed || !message ? 'border-[var(--wf-border)] bg-[var(--wf-surface)]' : `${palette.border} ${palette.bg}`} flex flex-col justify-between gap-2 h-full ${rowHeightClass}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--wf-text-muted)] truncate">
          <Bell className="w-3.5 h-3.5" />
          <span>{title}</span>
        </span>
        {!dismissed && Boolean(message) && updatedAt && (
          <button
            type="button"
            onClick={() => setDismissedAt(updatedAt)}
            title="Dismiss notification"
            className="text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      {dismissed || !message ? (
        <div className="text-xs text-[var(--wf-text-subtle)]">All clear — waiting for incoming alerts.</div>
      ) : (
        <div className="flex items-start gap-2.5">
          {palette.icon}
          <div className="min-w-0 flex-1">
            {caption && (
              <div className={`text-[10.5px] font-mono uppercase tracking-wider ${palette.text}`}>
                {caption}
              </div>
            )}
            <div className="text-xs font-medium text-[var(--wf-text)] break-words">{text}</div>
          </div>
        </div>
      )}
    </div>
  );
}
