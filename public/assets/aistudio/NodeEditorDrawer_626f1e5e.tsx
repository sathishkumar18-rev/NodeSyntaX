import { ClipboardPaste, Copy, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FlowNode, NodeDefinition, NodeFieldDef, TypedValueType } from '../types/flow';
import { getNodeStyle } from '../utils/nodeColors';
import { getSmartPlaceholder } from '../utils/fieldPlaceholder';
import { getScriptLanguageSpec } from '../utils/scriptTemplates';
import { AutoResizeTextarea } from './AutoResizeTextarea';
import { CodeEditor } from './CodeEditor';
import { ConfigNodeFieldEditor, NpmPortsSummary } from './ConfigNodeFieldEditor';
import { NodeHelpPanel } from './NodeHelpPanel';
import { NodeIcon } from './NodeIcon';

interface NodeEditorDrawerProps {
  node: FlowNode;
  def?: NodeDefinition;
  allNodes: FlowNode[];
  onSave: (updated: FlowNode) => void;
  onDelete: (nodeId: string) => void;
  onUpsertConfigNode?: (cfgNode: FlowNode) => void;
  onClose: () => void;
  editable: boolean;
}

const TYPED_OPTIONS: Array<{ value: TypedValueType; label: string }> = [
  { value: 'str', label: 'str' },
  { value: 'num', label: 'num' },
  { value: 'bool', label: 'bool' },
  { value: 'json', label: 'json' },
  { value: 'date', label: 'date' },
  { value: 'msg', label: 'msg.' },
  { value: 'flow', label: 'flow.' },
  { value: 'global', label: 'global.' },
  { value: 'env', label: 'env.' },
  { value: 're', label: 'regex' },
];

const SWITCH_OPS = [
  { value: 'eq', label: '==' },
  { value: 'neq', label: '!=' },
  { value: 'lt', label: '<' },
  { value: 'lte', label: '<=' },
  { value: 'gt', label: '>' },
  { value: 'gte', label: '>=' },
  { value: 'btwn', label: 'is between' },
  { value: 'cont', label: 'contains' },
  { value: 'regex', label: 'matches regex' },
  { value: 'true', label: 'is true' },
  { value: 'false', label: 'is false' },
  { value: 'null', label: 'is null' },
  { value: 'nnull', label: 'is not null' },
  { value: 'empty', label: 'is empty' },
  { value: 'nempty', label: 'is not empty' },
  { value: 'istype', label: 'is of type' },
  { value: 'else', label: 'otherwise' },
];

export function NodeEditorDrawer({
  node,
  def,
  allNodes,
  onSave,
  onDelete,
  onUpsertConfigNode,
  onClose,
  editable,
}: NodeEditorDrawerProps) {
  const [draft, setDraft] = useState<FlowNode>(() => structuredClone(node));
  const [tab, setTab] = useState<'props' | 'json' | 'help'>('props');
  const [rawJson, setRawJson] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  useEffect(() => {
    const copy = structuredClone(node);
    setDraft(copy);
    setRawJson(JSON.stringify(copy, null, 2));
    setJsonError(null);
  }, [node]);

  const setField = (key: string, value: unknown) => {
    setDraft((prev) => {
      const next = { ...prev, [key]: value };
      if (prev.type === 'switch' && key === 'rules' && Array.isArray(value)) {
        next.outputs = Math.max(1, value.length);
      }
      return next;
    });
  };

  const handleSave = () => {
    if (tab === 'json') {
      try {
        const parsed = JSON.parse(rawJson) as FlowNode;
        parsed.id = node.id;
        parsed.type = node.type;
        onSave(parsed);
      } catch (err) {
        setJsonError((err as Error).message);
      }
      return;
    }
    const finalDraft = { ...draft };
    // Ensure wires array matches output count
    const outCount =
      finalDraft.type === 'switch' && Array.isArray(finalDraft.rules)
        ? Math.max(1, finalDraft.rules.length)
        : def?.outputCountField
        ? Math.max(0, Number(finalDraft[def.outputCountField] ?? def.outputs))
        : typeof finalDraft.outputs === 'number'
        ? Math.max(0, finalDraft.outputs)
        : def?.outputs ?? (finalDraft.wires?.length || 0);
    if (outCount > 0) {
      const nextWires = Array.isArray(finalDraft.wires) ? [...finalDraft.wires] : [];
      while (nextWires.length < outCount) nextWires.push([]);
      finalDraft.wires = nextWires.slice(0, outCount);
    }
    onSave(finalDraft);
  };

  const renderField = (field: NodeFieldDef) => {
    const val = draft[field.key];

    if (field.type === 'boolean') {
      return (
        <label key={field.key} className="flex items-center gap-2.5 cursor-pointer py-1">
          <input
            type="checkbox"
            checked={Boolean(val)}
            onChange={(e) => setField(field.key, e.target.checked)}
            className="w-4 h-4 rounded accent-[var(--wf-accent)]"
          />
          <span className="text-xs font-medium text-[var(--wf-text)]">{field.label}</span>
        </label>
      );
    }

    if (field.type === 'select') {
      return (
        <div key={field.key} className="space-y-1">
          <label className="block text-xs font-medium text-[var(--wf-text-muted)]">{field.label}</label>
          <select
            value={String(val ?? field.default ?? '')}
            onChange={(e) => setField(field.key, e.target.value)}
            className="w-full h-9 px-2.5 text-xs rounded-md border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-border-strong)]"
          >
            {(field.options || []).map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (field.type === 'number') {
      return (
        <div key={field.key} className="space-y-1">
          <label className="block text-xs font-medium text-[var(--wf-text-muted)]">{field.label}</label>
          <input
            type="number"
            value={val === undefined || val === null ? '' : String(val)}
            placeholder={getSmartPlaceholder(field, def)}
            onChange={(e) => setField(field.key, e.target.value === '' ? '' : Number(e.target.value))}
            className="w-full h-9 px-2.5 text-xs font-mono tabular-nums rounded-md border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic focus:outline-none focus:border-[var(--wf-border-strong)]"
          />
        </div>
      );
    }

    if (field.type === 'textarea') {
      return (
        <div key={field.key} className="space-y-1">
          <label className="block text-xs font-medium text-[var(--wf-text-muted)]">{field.label}</label>
          <AutoResizeTextarea
            minRows={field.rows || 4}
            value={String(val ?? '')}
            placeholder={getSmartPlaceholder(field, def)}
            onChange={(e) => setField(field.key, e.target.value)}
            className="w-full p-2.5 text-xs font-mono leading-[16px] rounded-md border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic focus:outline-none focus:border-[var(--wf-border-strong)] resize-y whitespace-pre-wrap"
          />
        </div>
      );
    }

    if (field.type === 'code') {
      const isScriptCode = draft.type === 'script' && field.key === 'code';
      const activeLang = isScriptCode ? getScriptLanguageSpec(String(draft.language || 'python')) : null;
      return (
        <div key={field.key} className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-medium text-[var(--wf-text-muted)]">{field.label}</label>
            <div className="flex items-center gap-2">
              {isScriptCode && editable && (
                <button
                  type="button"
                  onClick={() => activeLang && setField('code', activeLang.template)}
                  className="text-[11px] font-mono text-[var(--wf-terminal)] hover:underline"
                >
                  Load example
                </button>
              )}
              <span className="text-[10px] font-mono text-[var(--wf-text-subtle)]">
                {activeLang ? activeLang.id : field.language || 'js'}
              </span>
            </div>
          </div>
          <CodeEditor
            rows={field.rows || 10}
            readOnly={!editable}
            language={activeLang ? activeLang.id : field.language || 'javascript'}
            value={String(val ?? '')}
            onChange={(nextVal) => setField(field.key, nextVal)}
          />
        </div>
      );
    }

    if (field.type === 'json') {
      return (
        <div key={field.key} className="space-y-1">
          <label className="block text-xs font-medium text-[var(--wf-text-muted)]">{field.label}</label>
          <CodeEditor
            rows={5}
            readOnly={!editable}
            language="json"
            value={typeof val === 'string' ? val : JSON.stringify(val ?? {}, null, 2)}
            onChange={(nextText) => {
              try {
                setField(field.key, JSON.parse(nextText));
              } catch {
                setField(field.key, nextText);
              }
            }}
          />
        </div>
      );
    }

    if (field.type === 'typedInput') {
      const typeKey = field.typeField || `${field.key}Type`;
      const curType = String(draft[typeKey] || field.types?.[0] || 'str');
      const allowed = field.types
        ? TYPED_OPTIONS.filter((o) => field.types!.includes(o.value))
        : TYPED_OPTIONS;
      const isFilePathField = field.key === 'filename';
      const cleanCopiedPath = (raw: string) => {
        const t = raw.trim();
        if (
          (t.startsWith('"') && t.endsWith('"')) ||
          (t.startsWith("'") && t.endsWith("'"))
        ) {
          return t.slice(1, -1).trim();
        }
        return t;
      };
      return (
        <div key={field.key} className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-medium text-[var(--wf-text-muted)] truncate">
              {field.label}
            </label>
            {isFilePathField && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  title="Paste PC path from clipboard (auto-strips quotes)"
                  onClick={async () => {
                    try {
                      const text = await navigator.clipboard.readText();
                      if (text) {
                        setField(typeKey, 'str');
                        setField(field.key, cleanCopiedPath(text));
                      }
                    } catch {
                      // Clipboard permission blocked; user can Ctrl+V directly in the input
                    }
                  }}
                  className="flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-mono rounded border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[var(--wf-text-muted)] hover:text-[var(--wf-terminal)] hover:border-[var(--wf-terminal)]/60 cursor-pointer"
                >
                  <ClipboardPaste className="w-3 h-3" />
                  <span>Paste PC Path</span>
                </button>
                <button
                  type="button"
                  title="Copy path"
                  onClick={() => {
                    navigator.clipboard?.writeText(String(val ?? '')).catch(() => {});
                  }}
                  className="flex items-center gap-1 px-1.5 py-0.5 text-[10.5px] font-mono rounded border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
          <div className="flex">
            <select
              value={curType}
              onChange={(e) => setField(typeKey, e.target.value)}
              className="h-9 px-2 text-xs font-mono rounded-l-md border border-r-0 border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[var(--wf-text)] focus:outline-none"
            >
              {allowed.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              disabled={curType === 'date'}
              value={curType === 'date' ? 'timestamp (ms)' : String(val ?? '')}
              onChange={(e) =>
                setField(
                  field.key,
                  isFilePathField && curType === 'str'
                    ? cleanCopiedPath(e.target.value)
                    : e.target.value,
                )
              }
              placeholder={getSmartPlaceholder(field, def, curType)}
              className="flex-1 min-w-0 h-9 px-2.5 text-xs font-mono rounded-r-md border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic disabled:opacity-60 focus:outline-none focus:border-[var(--wf-border-strong)]"
            />
          </div>
          {isFilePathField && (
            <p className="text-[10.5px] font-mono text-[var(--wf-text-subtle)]">
              {curType === 'str'
                ? 'Supports pasted PC paths (auto-strips quotes from "Copy as path"), ~/..., or {{msg.var}} / {{date}}.'
                : `Reads path dynamically from ${curType}.${String(val || 'filename')}.`}
            </p>
          )}
        </div>
      );
    }

    if (field.type === 'rules') {
      const rules = Array.isArray(val)
        ? (val as Array<{ t: string; v?: string; vt?: string; v2?: string }>)
        : [];
      const noValOps = new Set(['true', 'false', 'null', 'nnull', 'empty', 'nempty', 'else']);
      return (
        <div key={field.key} className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-[var(--wf-text-muted)]">{field.label}</label>
            <button
              type="button"
              onClick={() => setField(field.key, [...rules, { t: 'eq', v: '', vt: 'str' }])}
              className="flex items-center gap-1 text-[11px] font-medium text-[var(--wf-accent)] hover:underline"
            >
              <Plus className="w-3 h-3" /> Add rule
            </button>
          </div>
          <div className="space-y-1.5">
            {rules.map((r, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <span className="w-5 text-[10px] font-mono text-[var(--wf-text-subtle)] text-center shrink-0">
                  {idx + 1}
                </span>
                <select
                  value={r.t}
                  onChange={(e) => {
                    const next = [...rules];
                    next[idx] = { ...r, t: e.target.value };
                    setField(field.key, next);
                  }}
                  className="h-8 px-1.5 text-xs rounded border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)]"
                >
                  {SWITCH_OPS.map((op) => (
                    <option key={op.value} value={op.value}>
                      {op.label}
                    </option>
                  ))}
                </select>
                {!noValOps.has(r.t) && (
                  <>
                    <select
                      value={r.vt || 'str'}
                      onChange={(e) => {
                        const next = [...rules];
                        next[idx] = { ...r, vt: e.target.value };
                        setField(field.key, next);
                      }}
                      className="h-8 px-1 text-[11px] font-mono rounded border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[var(--wf-text)]"
                    >
                      <option value="str">str</option>
                      <option value="num">num</option>
                      <option value="msg">msg</option>
                      <option value="re">re</option>
                    </select>
                    <input
                      type="text"
                      value={String(r.v ?? '')}
                      onChange={(e) => {
                        const next = [...rules];
                        next[idx] = { ...r, v: e.target.value };
                        setField(field.key, next);
                      }}
                      className="flex-1 min-w-0 h-8 px-2 text-xs font-mono rounded border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)]"
                    />
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const next = rules.filter((_, i) => i !== idx);
                    setField(field.key, next.length > 0 ? next : [{ t: 'else' }]);
                  }}
                  className="p-1 text-[var(--wf-text-subtle)] hover:text-red-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (field.type === 'changeRules') {
      const rules = Array.isArray(val)
        ? (val as Array<{ t: string; p: string; pt?: string; to?: string; tot?: string; from?: string }>)
        : [];
      return (
        <div key={field.key} className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-[var(--wf-text-muted)]">{field.label}</label>
            <button
              type="button"
              onClick={() =>
                setField(field.key, [...rules, { t: 'set', p: 'payload', pt: 'msg', to: '', tot: 'str' }])
              }
              className="flex items-center gap-1 text-[11px] font-medium text-[var(--wf-accent)] hover:underline"
            >
              <Plus className="w-3 h-3" /> Add rule
            </button>
          </div>
          <div className="space-y-2">
            {rules.map((r, idx) => (
              <div
                key={idx}
                className="p-2 rounded-md border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] space-y-1.5"
              >
                <div className="flex items-center gap-1.5">
                  <select
                    value={r.t}
                    onChange={(e) => {
                      const next = [...rules];
                      next[idx] = { ...r, t: e.target.value };
                      setField(field.key, next);
                    }}
                    className="h-7 px-1.5 text-xs rounded border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)]"
                  >
                    <option value="set">Set</option>
                    <option value="change">Replace</option>
                    <option value="delete">Delete</option>
                    <option value="move">Move</option>
                  </select>
                  <select
                    value={r.pt || 'msg'}
                    onChange={(e) => {
                      const next = [...rules];
                      next[idx] = { ...r, pt: e.target.value };
                      setField(field.key, next);
                    }}
                    className="h-7 px-1.5 text-[11px] font-mono rounded border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)]"
                  >
                    <option value="msg">msg.</option>
                    <option value="flow">flow.</option>
                    <option value="global">global.</option>
                  </select>
                  <input
                    type="text"
                    value={r.p}
                    onChange={(e) => {
                      const next = [...rules];
                      next[idx] = { ...r, p: e.target.value };
                      setField(field.key, next);
                    }}
                    placeholder="payload"
                    className="flex-1 min-w-0 h-7 px-2 text-xs font-mono rounded border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)]"
                  />
                  <button
                    type="button"
                    onClick={() => setField(field.key, rules.filter((_, i) => i !== idx))}
                    className="p-1 text-[var(--wf-text-subtle)] hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                {r.t === 'change' && (
                  <input
                    type="text"
                    value={String(r.from ?? '')}
                    onChange={(e) => {
                      const next = [...rules];
                      next[idx] = { ...r, from: e.target.value };
                      setField(field.key, next);
                    }}
                    placeholder="Search text..."
                    className="w-full h-7 px-2 text-xs font-mono rounded border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)]"
                  />
                )}
                {r.t !== 'delete' && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[var(--wf-text-subtle)] w-8 shrink-0">to</span>
                    <select
                      value={r.tot || 'str'}
                      onChange={(e) => {
                        const next = [...rules];
                        next[idx] = { ...r, tot: e.target.value };
                        setField(field.key, next);
                      }}
                      className="h-7 px-1 text-[11px] font-mono rounded border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)]"
                    >
                      {TYPED_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={String(r.to ?? '')}
                      onChange={(e) => {
                        const next = [...rules];
                        next[idx] = { ...r, to: e.target.value };
                        setField(field.key, next);
                      }}
                      placeholder="value"
                      className="flex-1 min-w-0 h-7 px-2 text-xs font-mono rounded border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)]"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (field.type === 'multiselect') {
      const selected = Array.isArray(val) ? (val as string[]) : [];
      const candidates = allNodes.filter((n) => {
        if (n.id === node.id) return false;
        if (field.key === 'links') return n.type === 'link in';
        return n.type !== 'tab' && n.type !== 'subflow';
      });
      return (
        <div key={field.key} className="space-y-1.5">
          <label className="block text-xs font-medium text-[var(--wf-text-muted)]">{field.label}</label>
          <div className="max-h-40 overflow-y-auto wf-scroll rounded-md border border-[var(--wf-border)] divide-y divide-[var(--wf-border)]">
            {candidates.length === 0 ? (
              <div className="p-2.5 text-xs text-[var(--wf-text-subtle)]">No target nodes available.</div>
            ) : (
              candidates.map((c) => {
                const checked = selected.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className="flex items-center gap-2 px-2.5 py-1.5 text-xs cursor-pointer hover:bg-[var(--wf-surface-subtle)]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        const next = checked ? selected.filter((id) => id !== c.id) : [...selected, c.id];
                        setField(field.key, next);
                      }}
                      className="accent-[var(--wf-accent)]"
                    />
                    <span className="truncate flex-1">{c.name || c.type}</span>
                    <span className="font-mono text-[10px] text-[var(--wf-text-subtle)]">{c.type}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      );
    }

    if (field.type === 'injectProps') return null;

    if (field.configType && onUpsertConfigNode) {
      return (
        <ConfigNodeFieldEditor
          key={field.key}
          field={field}
          selectedId={String(val ?? '')}
          allNodes={allNodes}
          editable={editable}
          onSelectId={(id) => setField(field.key, id)}
          onUpsertConfigNode={onUpsertConfigNode}
        />
      );
    }

    if (field.type === 'color') {
      return (
        <div key={field.key} className="space-y-1">
          <label className="block text-xs font-medium text-[var(--wf-text-muted)]">
            {field.label}
            {field.required ? ' *' : ''}
          </label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={
                /^#[0-9a-fA-F]{6}$/.test(String(val || ''))
                  ? String(val)
                  : /^#[0-9a-fA-F]{6}$/.test(String(field.placeholder || ''))
                  ? String(field.placeholder)
                  : '#0d9488'
              }
              onChange={(e) => setField(field.key, e.target.value)}
              className="w-10 h-9 rounded-md border border-[var(--wf-border)] bg-[var(--wf-surface)] cursor-pointer shrink-0"
            />
            <input
              type="text"
              value={String(val ?? '')}
              placeholder={field.placeholder || '#0d9488'}
              onChange={(e) => setField(field.key, e.target.value)}
              className="flex-1 min-w-0 h-9 px-2.5 text-xs font-mono rounded-md border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)]"
            />
            {Boolean(val) && (
              <button
                type="button"
                onClick={() => setField(field.key, '')}
                title="Reset to default"
                className="h-9 px-2.5 text-xs rounded-md border border-[var(--wf-border)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] shrink-0 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      );
    }

    const isMediaSource = draft.type === 'ui_media' && field.key === 'source';

    // Default text / password input
    return (
      <div key={field.key} className="space-y-1">
        <label className="block text-xs font-medium text-[var(--wf-text-muted)]">
          {field.label}
          {field.required ? ' *' : ''}
        </label>
        <input
          type={field.type === 'password' ? 'password' : 'text'}
          value={String(val ?? '')}
          placeholder={getSmartPlaceholder(field, def)}
          onChange={(e) => setField(field.key, e.target.value)}
          className="w-full h-9 px-2.5 text-xs rounded-md border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic focus:outline-none focus:border-[var(--wf-border-strong)]"
        />
        {isMediaSource && (
          <label className="mt-1 w-full h-8 px-2.5 inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--wf-border)] bg-[var(--wf-surface)] hover:border-[var(--wf-terminal)] text-[11px] font-medium text-[var(--wf-text)] cursor-pointer transition-colors">
            <span>Upload Image / GIF / Video / Audio / PDF</span>
            <input
              type="file"
              accept="image/*,video/*,audio/*,.gif,.svg,.webp,.avif,.bmp,.mp4,.webm,.ogv,.mov,.mp3,.wav,.ogg,.m4a,.pdf"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  const dataUrl = await new Promise<string>((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(String(reader.result || ''));
                    reader.onerror = () => reject(new Error('Read failed'));
                    reader.readAsDataURL(file);
                  });
                  const res = await fetch('/api/media/upload', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      filename: file.name,
                      dataUrl,
                      mimeType: file.type || undefined,
                    }),
                  });
                  const data = await res.json();
                  if (res.ok && data?.ok && data?.file?.url) {
                    setField(field.key, data.file.url);
                  }
                } catch {
                  // silently leave field editable
                }
              }}
            />
          </label>
        )}
      </div>
    );
  };

  const headerStyle = getNodeStyle(node.type, def);

  return (
    <div className="fixed inset-y-0 right-0 z-40 w-[440px] max-w-[92vw] flex flex-col border-l border-[var(--wf-border-strong)] bg-[var(--wf-panel)] shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--wf-border)] bg-[var(--wf-surface-subtle)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-7 h-7 rounded-[2px] flex items-center justify-center shrink-0 border border-black/25"
            style={{ background: headerStyle.headerBg, color: headerStyle.headerText }}
          >
            <NodeIcon name={def?.icon || 'package'} className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[var(--wf-text)] truncate">
              Edit {def?.paletteLabel || node.type}
            </h2>
            <p className="text-[11px] font-mono text-[var(--wf-text-subtle)] truncate">
              {node.id} · {node.type}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:bg-[var(--wf-surface)] hover:text-[var(--wf-text)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center justify-between px-4 border-b border-[var(--wf-border)] bg-[var(--wf-surface-subtle)]">
        <div className="flex items-center gap-4">
          {(['props', 'json', 'help'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                if (t === 'json') {
                  setRawJson(JSON.stringify(draft, null, 2));
                  setJsonError(null);
                }
                setTab(t);
              }}
              className={`py-2.5 text-xs font-medium border-b-2 transition-colors ${
                tab === t
                  ? 'border-[var(--wf-accent)] text-[var(--wf-text)]'
                  : 'border-transparent text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
              }`}
            >
              {t === 'props' ? 'Properties' : t === 'json' ? 'Raw JSON' : 'Help'}
            </button>
          ))}
        </div>

        <label className={`flex items-center gap-1.5 text-xs text-[var(--wf-text-muted)] ${editable ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}>
          <input
            type="checkbox"
            disabled={!editable}
            checked={!draft.d}
            onChange={(e) => setField('d', !e.target.checked)}
            className="accent-[var(--wf-accent)]"
          />
          <span>Enabled</span>
        </label>
      </div>

      {!editable && (
        <div className="px-4 py-2 border-b border-[var(--wf-border)] bg-[var(--wf-surface)] text-[11px] font-mono text-[var(--wf-text-muted)]">
          Read-only while running — press Stop to edit
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto wf-scroll p-4 space-y-4">
        {tab === 'props' && (
          <fieldset disabled={!editable} className={`space-y-4 ${!editable ? 'opacity-75' : ''}`}>
            <NpmPortsSummary
              def={def}
              node={draft}
              editable={editable}
              onChangeOutputs={(count) => {
                setDraft((prev) => {
                  const nextWires = Array.isArray(prev.wires) ? [...prev.wires] : [];
                  while (nextWires.length < count) nextWires.push([]);
                  return { ...prev, outputs: count, wires: nextWires.slice(0, count) };
                });
              }}
            />
            {(def?.fields || [{ key: 'name', label: 'Name', type: 'text' }]).map(renderField)}
            <div className="pt-2 border-t border-[var(--wf-border)] space-y-1">
              <label className="block text-xs font-medium text-[var(--wf-text-muted)]">Notes</label>
              <textarea
                rows={2}
                value={String(draft.info || '')}
                onChange={(e) => setField('info', e.target.value)}
                placeholder="Optional documentation for this node..."
                className="w-full p-2 text-xs rounded-md border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)] focus:outline-none"
              />
            </div>
          </fieldset>
        )}

        {tab === 'json' && (
          <div className="space-y-2">
            <p className="text-xs text-[var(--wf-text-subtle)]">
              Direct Node-RED node JSON configuration. Useful for custom properties on npm packages.
            </p>
            <CodeEditor
              rows={20}
              readOnly={!editable}
              language="json"
              value={rawJson}
              onChange={(next) => {
                setRawJson(next);
                setJsonError(null);
              }}
            />
            {jsonError && (
              <p className="text-xs text-red-500 font-mono">{jsonError}</p>
            )}
          </div>
        )}

        {tab === 'help' && (
          <NodeHelpPanel node={draft} def={def} />
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--wf-border)] bg-[var(--wf-surface-subtle)]">
        <button
          type="button"
          disabled={!editable}
          onClick={() => onDelete(node.id)}
          className="flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3.5 rounded-md text-xs font-medium border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)] hover:bg-[var(--wf-surface-subtle)]"
          >
            {editable ? 'Cancel' : 'Close'}
          </button>
          {editable && (
            <button
              type="button"
              onClick={handleSave}
              className="h-8 px-4 rounded-md text-xs font-semibold text-white bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] transition-colors"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
