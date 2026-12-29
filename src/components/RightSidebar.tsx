import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  ExternalLink,
  FileText,
  Maximize2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  ContextSnapshot,
  DebugMessage,
  FlowNode,
  NodeDefinition,
  NodeFieldDef,
  RuntimeSnapshot,
  TypedValueType,
} from '../types/flow';
import { getNodeStyle } from '../utils/nodeColors';
import { getSmartPlaceholder } from '../utils/fieldPlaceholder';
import { getScriptLanguageSpec } from '../utils/scriptTemplates';
import { AiChatPanel, type ChatTurn } from './AiChatPanel';
import { AutoResizeTextarea } from './AutoResizeTextarea';
import { CodeEditor } from './CodeEditor';
import { ConfigNodeFieldEditor, NpmPortsSummary } from './ConfigNodeFieldEditor';
import { NodeHelpBrowser, NodeHelpPanel } from './NodeHelpPanel';

export interface TrafficEvent {
  id: string;
  from: string;
  to: string;
  port: number;
  ts: string;
}

interface RightSidebarProps {
  activePanel: 'properties' | 'debug' | 'traffic' | 'ai';
  onChangePanel: (p: 'properties' | 'debug' | 'traffic' | 'ai') => void;
  selectedNode?: FlowNode;
  selectedDef?: NodeDefinition;
  palette?: NodeDefinition[];
  allNodes: FlowNode[];
  debugMessages: DebugMessage[];
  trafficEvents: TrafficEvent[];
  activeTabId: string;
  snapshot: RuntimeSnapshot;
  context: ContextSnapshot;
  onUpdateNode: (updated: FlowNode) => void;
  onDeleteNode: (nodeId: string) => void;
  onUpsertConfigNode?: (cfgNode: FlowNode) => void;
  onClearDebug: () => void;
  onClearTraffic: () => void;
  onJumpToNode: (nodeId: string, tabId: string) => void;
  onRefreshContext: () => void;
  onClearContext: (scope: 'global' | 'flow' | 'node', id?: string) => void;
  onOpenFullEditor: (nodeId: string) => void;
  onImportFlow?: (nodes: FlowNode[]) => void;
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
  { value: 'btwn', label: 'btwn' },
  { value: 'cont', label: 'cont' },
  { value: 'regex', label: 'regex' },
  { value: 'true', label: 'is true' },
  { value: 'false', label: 'is false' },
  { value: 'null', label: 'is null' },
  { value: 'nnull', label: 'not null' },
  { value: 'empty', label: 'empty' },
  { value: 'nempty', label: 'not empty' },
  { value: 'istype', label: 'type' },
  { value: 'else', label: 'else' },
];

export function RightSidebar({
  activePanel,
  onChangePanel,
  selectedNode,
  selectedDef,
  palette = [],
  allNodes,
  debugMessages,
  trafficEvents,
  activeTabId,
  snapshot,
  context,
  onUpdateNode,
  onDeleteNode,
  onUpsertConfigNode,
  onClearDebug,
  onClearTraffic,
  onJumpToNode,
  onRefreshContext,
  onClearContext,
  onOpenFullEditor,
  onImportFlow,
  editable,
}: RightSidebarProps) {
  const [propSubTab, setPropSubTab] = useState<'form' | 'json' | 'help'>('form');
  const [showInlineHelp, setShowInlineHelp] = useState(true);
  const [rawJson, setRawJson] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [testResult, setTestResult] = useState<{ path: string; text: string; status: number } | null>(null);
  const [filePreview, setFilePreview] = useState<{ name: string; content: string } | null>(null);
  const [aiMessages, setAiMessages] = useState<ChatTurn[]>([]);

  const nodeNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of allNodes) m.set(n.id, n.name || n.type);
    return m;
  }, [allNodes]);

  useEffect(() => {
    if (selectedNode) {
      setRawJson(JSON.stringify(selectedNode, null, 2));
      setJsonError(null);
    }
  }, [selectedNode]);

  const setField = (key: string, value: unknown) => {
    if (!selectedNode) return;
    const next: FlowNode = { ...selectedNode, [key]: value };
    if (next.type === 'switch' && key === 'rules' && Array.isArray(value)) {
      const count = Math.max(1, value.length);
      next.outputs = count;
      const nextWires = Array.isArray(next.wires) ? [...next.wires] : [];
      while (nextWires.length < count) nextWires.push([]);
      next.wires = nextWires.slice(0, count);
    }
    if (selectedDef?.outputCountField && key === selectedDef.outputCountField) {
      const count = Math.max(0, Number(value ?? 1));
      const nextWires = Array.isArray(next.wires) ? [...next.wires] : [];
      while (nextWires.length < count) nextWires.push([]);
      next.wires = nextWires.slice(0, count);
    }
    onUpdateNode(next);
  };

  const handleApplyRawJson = () => {
    if (!selectedNode) return;
    try {
      const parsed = JSON.parse(rawJson) as FlowNode;
      parsed.id = selectedNode.id;
      parsed.type = selectedNode.type;
      onUpdateNode(parsed);
      setJsonError(null);
    } catch (err) {
      setJsonError((err as Error).message);
    }
  };

  const handleClearActive = () => {
    if (activePanel === 'debug') onClearDebug();
    else if (activePanel === 'traffic') onClearTraffic();
    else if (activePanel === 'ai') setAiMessages([]);
  };

  const handleApplyAiCode = (code: string, lang: string) => {
    if (!selectedNode || !editable) return;
    if (selectedNode.type === 'function') {
      onUpdateNode({ ...selectedNode, func: code });
      onChangePanel('properties');
    } else if (selectedNode.type === 'powershell') {
      onUpdateNode({ ...selectedNode, script: code });
      onChangePanel('properties');
    } else if (selectedNode.type === 'script') {
      const normalized =
        lang === 'js' || lang === 'ts' || lang === 'node'
          ? 'javascript'
          : lang === 'py' || lang === 'python3'
          ? 'python'
          : lang === 'ps1' || lang === 'pwsh' || lang === 'ps'
          ? 'powershell'
          : lang === 'sh' || lang === 'shell'
          ? 'bash'
          : lang === 'cs' || lang === 'c#'
          ? 'csharp'
          : lang === 'c++' || lang === 'cc'
          ? 'cpp'
          : lang;
      const validLangs = new Set([
        'python', 'powershell', 'javascript', 'bash', 'java',
        'csharp', 'c', 'cpp', 'go', 'rust', 'ruby', 'php',
      ]);
      onUpdateNode({
        ...selectedNode,
        code,
        ...(validLangs.has(normalized) ? { language: normalized } : {}),
      });
      onChangePanel('properties');
    }
  };

  const handleTestEndpoint = async (method: string, epPath: string) => {
    try {
      const res = await fetch(`/http${epPath}`, {
        method: method === 'GET' || method === 'DELETE' ? method : 'POST',
        headers: method === 'GET' || method === 'DELETE' ? undefined : { 'Content-Type': 'application/json' },
        body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify({ sample: true }),
      });
      const text = await res.text();
      setTestResult({ path: epPath, text, status: res.status });
    } catch (err) {
      setTestResult({ path: epPath, text: (err as Error).message, status: 0 });
    }
  };

  const handleOpenFile = async (name: string) => {
    try {
      const res = await fetch(`/api/files/${encodeURIComponent(name)}`);
      const data = await res.json();
      setFilePreview({ name, content: data.content || '' });
    } catch {
      setFilePreview({ name, content: 'Failed to read file.' });
    }
  };

  const renderField = (field: NodeFieldDef) => {
    if (!selectedNode) return null;
    const val = selectedNode[field.key];

    if (field.type === 'injectProps') return null;

    if (field.type === 'boolean') {
      return (
        <label key={field.key} className="flex items-center gap-2 cursor-pointer py-1">
          <input
            type="checkbox"
            checked={Boolean(val)}
            onChange={(e) => setField(field.key, e.target.checked)}
            className="w-3.5 h-3.5 accent-[var(--wf-terminal)]"
          />
          <span className="text-[11.5px] text-[var(--wf-text)]">{field.label}</span>
        </label>
      );
    }

    if (field.type === 'select') {
      return (
        <div key={field.key} className="space-y-1">
          <label className="block text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
            {field.label}
          </label>
          <select
            value={String(val ?? field.default ?? '')}
            onChange={(e) => setField(field.key, e.target.value)}
            className="w-full h-8 px-2 text-[11.5px] rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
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
          <label className="block text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
            {field.label}
          </label>
          <input
            type="number"
            value={val === undefined || val === null ? '' : String(val)}
            placeholder={getSmartPlaceholder(field, selectedDef)}
            onChange={(e) =>
              setField(field.key, e.target.value === '' ? '' : Number(e.target.value))
            }
            className="w-full h-8 px-2 text-[11.5px] font-mono tabular-nums rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic focus:outline-none focus:border-[var(--wf-terminal)]"
          />
        </div>
      );
    }

    if (field.type === 'textarea') {
      return (
        <div key={field.key} className="space-y-1">
          <label className="block text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
            {field.label}
          </label>
          <AutoResizeTextarea
            minRows={field.rows || 4}
            value={String(val ?? '')}
            placeholder={getSmartPlaceholder(field, selectedDef)}
            onChange={(e) => setField(field.key, e.target.value)}
            className="w-full p-2 text-[11.5px] font-mono leading-[16px] rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic focus:outline-none focus:border-[var(--wf-terminal)] resize-y whitespace-pre-wrap"
          />
        </div>
      );
    }

    if (field.type === 'code') {
      const isScriptCode = selectedNode?.type === 'script' && field.key === 'code';
      const activeLang = isScriptCode ? getScriptLanguageSpec(String(selectedNode.language || 'python')) : null;
      return (
        <div key={field.key} className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
              {field.label}
            </label>
            <div className="flex items-center gap-2">
              {isScriptCode && editable && (
                <button
                  type="button"
                  onClick={() => activeLang && setField('code', activeLang.template)}
                  className="text-[10px] font-mono text-[var(--wf-terminal)] hover:underline"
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
            rows={field.rows || 9}
            value={String(val ?? '')}
            readOnly={!editable}
            language={activeLang ? activeLang.id : field.language || 'javascript'}
            onChange={(nextVal) => setField(field.key, nextVal)}
          />
        </div>
      );
    }

    if (field.type === 'json') {
      return (
        <div key={field.key} className="space-y-1">
          <label className="block text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
            {field.label}
          </label>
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
      const curType = String(selectedNode[typeKey] || field.types?.[0] || 'str');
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
            <label className="block text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)] truncate">
              {field.label}
            </label>
            {isFilePathField && (
              <div className="flex items-center gap-1 shrink-0">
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
                  className="flex items-center gap-0.5 px-1.5 py-0.5 text-[9.5px] font-mono rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-surface)] text-[var(--wf-text-muted)] hover:text-[var(--wf-terminal)] hover:border-[var(--wf-terminal)]/60 cursor-pointer"
                >
                  <ClipboardPaste className="w-2.5 h-2.5" />
                  <span>Paste</span>
                </button>
                <button
                  type="button"
                  title="Copy path"
                  onClick={() => {
                    navigator.clipboard?.writeText(String(val ?? '')).catch(() => {});
                  }}
                  className="flex items-center gap-0.5 px-1.5 py-0.5 text-[9.5px] font-mono rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-surface)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] cursor-pointer"
                >
                  <Copy className="w-2.5 h-2.5" />
                </button>
              </div>
            )}
          </div>
          <div className="flex">
            <select
              value={curType}
              onChange={(e) => setField(typeKey, e.target.value)}
              className="h-8 px-1.5 text-[11px] font-mono rounded-l-[2px] border border-r-0 border-[var(--wf-border-strong)] bg-[var(--wf-surface)] text-[var(--wf-text)] focus:outline-none"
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
              value={curType === 'date' ? 'timestamp' : String(val ?? '')}
              placeholder={getSmartPlaceholder(field, selectedDef, curType)}
              onChange={(e) =>
                setField(
                  field.key,
                  isFilePathField && curType === 'str'
                    ? cleanCopiedPath(e.target.value)
                    : e.target.value,
                )
              }
              className="flex-1 min-w-0 h-8 px-2 text-[11.5px] font-mono rounded-r-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic disabled:opacity-60 focus:outline-none focus:border-[var(--wf-terminal)]"
            />
          </div>
          {isFilePathField && (
            <p className="text-[10px] font-mono text-[var(--wf-text-subtle)] leading-tight">
              {curType === 'str'
                ? 'Paste any PC path ("Copy as path"), ~/..., or {{msg.var}} / {{date}}.'
                : `Reads path dynamically from ${curType}.${String(val || 'filename')}.`}
            </p>
          )}
        </div>
      );
    }

    if (field.type === 'rules') {
      const rules = Array.isArray(val)
        ? (val as Array<{ t: string; v?: string; vt?: string }>)
        : [];
      const noVal = new Set(['true', 'false', 'null', 'nnull', 'empty', 'nempty', 'else']);
      return (
        <div key={field.key} className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
              {field.label}
            </label>
            <button
              type="button"
              onClick={() => setField(field.key, [...rules, { t: 'eq', v: '', vt: 'str' }])}
              className="flex items-center gap-1 text-[10.5px] font-medium text-[var(--wf-terminal)] hover:underline"
            >
              <Plus className="w-3 h-3" /> Add
            </button>
          </div>
          <div className="space-y-1">
            {rules.map((r, idx) => (
              <div key={idx} className="flex items-center gap-1">
                <span className="w-5 text-[10px] font-mono text-[var(--wf-text-subtle)] shrink-0">
                  R{idx + 1}
                </span>
                <select
                  value={r.t}
                  onChange={(e) => {
                    const next = [...rules];
                    next[idx] = { ...r, t: e.target.value };
                    setField(field.key, next);
                  }}
                  className="h-7 px-1 text-[11px] rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                >
                  {SWITCH_OPS.map((op) => (
                    <option key={op.value} value={op.value}>
                      {op.label}
                    </option>
                  ))}
                </select>
                {!noVal.has(r.t) && (
                  <input
                    type="text"
                    value={String(r.v ?? '')}
                    onChange={(e) => {
                      const next = [...rules];
                      next[idx] = { ...r, v: e.target.value };
                      setField(field.key, next);
                    }}
                    className="flex-1 min-w-0 h-7 px-1.5 text-[11px] font-mono rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    const next = rules.filter((_, i) => i !== idx);
                    setField(field.key, next.length > 0 ? next : [{ t: 'else' }]);
                  }}
                  className="p-1 text-[var(--wf-text-subtle)] hover:text-red-500"
                >
                  <Trash2 className="w-3 h-3" />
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
        <div key={field.key} className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
              {field.label}
            </label>
            <button
              type="button"
              onClick={() =>
                setField(field.key, [...rules, { t: 'set', p: 'payload', pt: 'msg', to: '', tot: 'str' }])
              }
              className="flex items-center gap-1 text-[10.5px] font-medium text-[var(--wf-terminal)] hover:underline"
            >
              <Plus className="w-3 h-3" /> Add
            </button>
          </div>
          {rules.map((r, idx) => (
            <div
              key={idx}
              className="p-2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] space-y-1.5"
            >
              <div className="flex items-center gap-1">
                <select
                  value={r.t}
                  onChange={(e) => {
                    const next = [...rules];
                    next[idx] = { ...r, t: e.target.value };
                    setField(field.key, next);
                  }}
                  className="h-7 px-1 text-[11px] rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                >
                  <option value="set">set</option>
                  <option value="change">replace</option>
                  <option value="delete">delete</option>
                  <option value="move">move</option>
                </select>
                <input
                  type="text"
                  value={r.p}
                  onChange={(e) => {
                    const next = [...rules];
                    next[idx] = { ...r, p: e.target.value };
                    setField(field.key, next);
                  }}
                  className="flex-1 min-w-0 h-7 px-1.5 text-[11px] font-mono rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                />
                <button
                  type="button"
                  onClick={() => setField(field.key, rules.filter((_, i) => i !== idx))}
                  className="p-1 text-[var(--wf-text-subtle)] hover:text-red-500"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              {r.t !== 'delete' && (
                <input
                  type="text"
                  value={String(r.to ?? '')}
                  placeholder="new value"
                  onChange={(e) => {
                    const next = [...rules];
                    next[idx] = { ...r, to: e.target.value };
                    setField(field.key, next);
                  }}
                  className="w-full h-7 px-1.5 text-[11px] font-mono rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
                />
              )}
            </div>
          ))}
        </div>
      );
    }

    if (field.type === 'multiselect') {
      const selected = Array.isArray(val) ? (val as string[]) : [];
      const candidates = allNodes.filter((n) => {
        if (n.id === selectedNode.id) return false;
        if (field.key === 'links') return n.type === 'link in';
        return n.type !== 'tab' && n.type !== 'subflow';
      });
      return (
        <div key={field.key} className="space-y-1">
          <label className="block text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
            {field.label}
          </label>
          <div className="max-h-32 overflow-y-auto wf-scroll rounded-[2px] border border-[var(--wf-border)] divide-y divide-[var(--wf-border)]">
            {candidates.length === 0 ? (
              <div className="p-2 text-[11px] text-[var(--wf-text-subtle)]">No target nodes.</div>
            ) : (
              candidates.map((c) => {
                const checked = selected.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className="flex items-center gap-2 px-2 py-1 text-[11px] cursor-pointer hover:bg-[var(--wf-surface)]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        const next = checked ? selected.filter((id) => id !== c.id) : [...selected, c.id];
                        setField(field.key, next);
                      }}
                      className="accent-[var(--wf-terminal)]"
                    />
                    <span className="truncate flex-1">{c.name || c.type}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      );
    }

    if (field.configType && onUpsertConfigNode) {
      return (
        <ConfigNodeFieldEditor
          key={field.key}
          field={field}
          selectedId={String(val ?? '')}
          allNodes={allNodes}
          editable={editable}
          compact
          onSelectId={(id) => setField(field.key, id)}
          onUpsertConfigNode={onUpsertConfigNode}
        />
      );
    }

    if (field.type === 'color') {
      return (
        <div key={field.key} className="space-y-1">
          <label className="block text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
            {field.label}
            {field.required ? ' *' : ''}
          </label>
          <div className="flex items-center gap-1.5">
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
              className="w-8 h-8 rounded-[2px] border border-[var(--wf-border-strong)] bg-transparent cursor-pointer shrink-0"
            />
            <input
              type="text"
              value={String(val ?? '')}
              placeholder={field.placeholder || '#0d9488'}
              onChange={(e) => setField(field.key, e.target.value)}
              className="flex-1 min-w-0 h-8 px-2 text-[11.5px] font-mono rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
            />
            {Boolean(val) && (
              <button
                type="button"
                onClick={() => setField(field.key, '')}
                title="Reset to default"
                className="h-8 px-2 text-[10.5px] rounded-[2px] border border-[var(--wf-border-strong)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:border-[var(--wf-text-subtle)] shrink-0 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      );
    }

    const isMediaSource = selectedNode?.type === 'ui_media' && field.key === 'source';

    return (
      <div key={field.key} className="space-y-1">
        <label className="block text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
          {field.label}
          {field.required ? ' *' : ''}
        </label>
        <input
          type={field.type === 'password' ? 'password' : 'text'}
          value={String(val ?? '')}
          placeholder={getSmartPlaceholder(field, selectedDef)}
          onChange={(e) => setField(field.key, e.target.value)}
          className="w-full h-8 px-2 text-[11.5px] font-mono rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)]/70 placeholder:italic focus:outline-none focus:border-[var(--wf-terminal)]"
        />
        {isMediaSource && (
          <label className="mt-1 w-full h-7 px-2 inline-flex items-center justify-center gap-1.5 rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-surface)] hover:border-[var(--wf-terminal)] text-[10.5px] font-medium text-[var(--wf-text)] cursor-pointer transition-colors">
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

  return (
    <aside className="w-[360px] shrink-0 flex flex-col border-l border-[var(--wf-border)] bg-[var(--wf-panel)]">
      {/* Header tabs: Properties | Debug | Traffic | AI Chat | Clear */}
      <div className="h-9 shrink-0 flex items-center border-b border-[var(--wf-border)] bg-[var(--wf-panel)] select-none">
        {(['properties', 'debug', 'traffic', 'ai'] as const).map((tabKey) => {
          const active = activePanel === tabKey;
          const label =
            tabKey === 'properties'
              ? 'Properties'
              : tabKey === 'debug'
              ? 'Debug'
              : tabKey === 'traffic'
              ? 'Traffic'
              : 'AI Chat';
          return (
            <button
              key={tabKey}
              type="button"
              onClick={() => onChangePanel(tabKey)}
              className={`flex-1 h-full px-1.5 text-[11px] font-medium border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-[var(--wf-text)] text-[var(--wf-text)] bg-[var(--wf-surface-subtle)]'
                  : 'border-transparent text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
              }`}
            >
              {label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={handleClearActive}
          className="h-full px-2.5 text-[10.5px] font-medium border-l border-[var(--wf-border)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface-subtle)] shrink-0"
        >
          Clear
        </button>
      </div>

      {/* PROPERTIES PANEL */}
      {activePanel === 'properties' && (
        <div className="flex-1 overflow-y-auto wf-scroll p-3">
          {!selectedNode ? (
            <NodeHelpBrowser palette={palette} />
          ) : (
            <div className="space-y-3">
              {/* Node Banner */}
              <div
                className="flex items-center justify-between px-2.5 h-8 rounded-[2px]"
                style={{
                  background: getNodeStyle(selectedNode.type, selectedDef).headerBg,
                  color: getNodeStyle(selectedNode.type, selectedDef).headerText,
                }}
              >
                <span className="text-[11.5px] font-bold uppercase tracking-wide truncate">
                  {selectedDef?.paletteLabel || selectedNode.type}
                </span>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenFullEditor(selectedNode.id)}
                    title={editable ? 'Open full properties drawer' : 'Inspect node properties (read-only)'}
                    className="p-1 rounded hover:bg-black/20"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  {editable && (
                    <button
                      type="button"
                      onClick={() => onDeleteNode(selectedNode.id)}
                      title="Delete node"
                      className="p-1 rounded hover:bg-black/20"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {!editable && (
                <div className="px-2 py-1.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[10.5px] font-mono text-[var(--wf-text-muted)]">
                  Read-only while running — press Stop to edit
                </div>
              )}

              {/* Sub-tabs: Form | JSON | Help */}
              <div className="flex items-center justify-between border-b border-[var(--wf-border)]">
                <div className="flex gap-3">
                  {(['form', 'json', 'help'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        if (st === 'json') setRawJson(JSON.stringify(selectedNode, null, 2));
                        setPropSubTab(st);
                      }}
                      className={`pb-1.5 text-[11px] font-medium border-b-2 ${
                        propSubTab === st
                          ? 'border-[var(--wf-terminal)] text-[var(--wf-text)]'
                          : 'border-transparent text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)]'
                      }`}
                    >
                      {st === 'form' ? 'Fields' : st === 'json' ? 'JSON' : 'Help'}
                    </button>
                  ))}
                </div>
                <label className={`flex items-center gap-1.5 pb-1.5 text-[10.5px] text-[var(--wf-text-muted)] ${editable ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}>
                  <input
                    type="checkbox"
                    disabled={!editable}
                    checked={!selectedNode.d}
                    onChange={(e) => setField('d', !e.target.checked)}
                    className="accent-[var(--wf-terminal)]"
                  />
                  <span>Enabled</span>
                </label>
              </div>

              {propSubTab === 'form' && (
                <div className="space-y-3">
                  <NpmPortsSummary
                    def={selectedDef}
                    node={selectedNode}
                    editable={editable}
                    onChangeOutputs={(count) => {
                      const nextWires = Array.isArray(selectedNode.wires)
                        ? [...selectedNode.wires]
                        : [];
                      while (nextWires.length < count) nextWires.push([]);
                      onUpdateNode({
                        ...selectedNode,
                        outputs: count,
                        wires: nextWires.slice(0, count),
                      });
                    }}
                  />
                  <fieldset disabled={!editable} className={`space-y-3 ${!editable ? 'opacity-75' : ''}`}>
                    {(selectedDef?.fields || [{ key: 'name', label: 'Name', type: 'text' }]).map(renderField)}
                  </fieldset>

                  {/* Inline Node Help Reference right inside Properties */}
                  <div className="pt-2 border-t border-[var(--wf-border)]">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowInlineHelp((v) => !v)}
                        className="flex items-center gap-1.5 text-[10.5px] font-mono uppercase tracking-wider text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)] transition-colors"
                      >
                        {showInlineHelp ? (
                          <ChevronDown className="w-3 h-3" />
                        ) : (
                          <ChevronRight className="w-3 h-3" />
                        )}
                        <BookOpen className="w-3 h-3" />
                        <span>Node Help</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPropSubTab('help')}
                        className="text-[10.5px] text-[var(--wf-terminal)] hover:underline"
                      >
                        Full docs
                      </button>
                    </div>
                    {showInlineHelp && (
                      <div className="mt-2 p-2.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)]">
                        <NodeHelpPanel node={selectedNode} def={selectedDef} compact />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {propSubTab === 'json' && (
                <div className="space-y-2">
                  <CodeEditor
                    rows={16}
                    readOnly={!editable}
                    language="json"
                    value={rawJson}
                    onChange={(next) => {
                      setRawJson(next);
                      setJsonError(null);
                    }}
                  />
                  {jsonError && <p className="text-[11px] font-mono text-red-500">{jsonError}</p>}
                  <button
                    type="button"
                    disabled={!editable}
                    onClick={handleApplyRawJson}
                    className="w-full h-8 rounded-[2px] text-[11.5px] font-semibold bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] text-white disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Apply JSON
                  </button>
                </div>
              )}

              {propSubTab === 'help' && (
                <NodeHelpPanel node={selectedNode} def={selectedDef} />
              )}
            </div>
          )}
        </div>
      )}

      {/* DEBUG PANEL */}
      {activePanel === 'debug' && (
        <div className="flex-1 overflow-y-auto wf-scroll divide-y divide-[var(--wf-border)]">
          {debugMessages.length === 0 ? (
            <p className="p-3 text-[12px] text-[var(--wf-text-muted)]">
              No debug messages yet. Click fire on an inject node.
            </p>
          ) : (
            debugMessages.map((m) => {
              const expanded = expandedIds.has(m.id);
              const colorClass =
                m.level === 'error'
                  ? 'text-red-400'
                  : m.level === 'warn'
                  ? 'text-amber-400'
                  : 'text-[var(--wf-text)]';
              return (
                <div key={m.id} className="px-3 py-2 text-[11px] hover:bg-[var(--wf-surface-subtle)]">
                  <div className="flex items-center justify-between text-[10px] text-[var(--wf-text-subtle)]">
                    <span className="font-mono tabular-nums">
                      {new Date(m.timestamp).toLocaleTimeString()}
                    </span>
                    <button
                      type="button"
                      onClick={() => onJumpToNode(m.nodeId, m.tabId)}
                      className="text-[var(--wf-terminal)] hover:underline truncate max-w-[160px]"
                    >
                      {m.nodeName}
                    </button>
                  </div>
                  <div className="mt-1 flex items-start gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(m.id)) next.delete(m.id);
                          else next.add(m.id);
                          return next;
                        })
                      }
                      className={`flex-1 text-left font-mono break-all ${colorClass}`}
                    >
                      {expanded ? (
                        <pre className="p-2 mt-1 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] overflow-x-auto whitespace-pre-wrap text-[10.5px]">
                          {JSON.stringify(m.payload, null, 2)}
                        </pre>
                      ) : (
                        <span>
                          {typeof m.payload === 'string'
                            ? m.payload
                            : JSON.stringify(m.payload).slice(0, 140)}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard?.writeText(JSON.stringify(m.payload, null, 2))}
                      title="Copy payload"
                      className="p-0.5 text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)]"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TRAFFIC PANEL (Live wire hops + Endpoints + Context + Files) */}
      {activePanel === 'traffic' && (
        <div className="flex-1 overflow-y-auto wf-scroll p-3 space-y-5 text-[11px]">
          <section className="space-y-1.5">
            <h3 className="text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
              Live Wire Traffic ({trafficEvents.length})
            </h3>
            {trafficEvents.length === 0 ? (
              <p className="text-[var(--wf-text-muted)]">No wire activity yet.</p>
            ) : (
              <div className="space-y-1 max-h-48 overflow-y-auto wf-scroll font-mono text-[10.5px]">
                {trafficEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)]"
                  >
                    <span className="truncate text-[var(--wf-text)]">
                      {nodeNameMap.get(ev.from) || ev.from}
                      <span className="text-[var(--wf-terminal)] mx-1.5">→</span>
                      {nodeNameMap.get(ev.to) || ev.to}
                    </span>
                    <span className="text-[var(--wf-text-subtle)] tabular-nums shrink-0">
                      {new Date(ev.ts).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-1.5 pt-3 border-t border-[var(--wf-border)]">
            <h3 className="text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
              HTTP Endpoints ({snapshot.httpEndpoints.length})
            </h3>
            {snapshot.httpEndpoints.map((ep) => (
              <div
                key={ep.nodeId}
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)]"
              >
                <span className="font-mono truncate">
                  {ep.method} /http{ep.path}
                </span>
                <button
                  type="button"
                  onClick={() => handleTestEndpoint(ep.method, ep.path)}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-[2px] border border-[var(--wf-border-strong)] hover:border-[var(--wf-terminal)] shrink-0"
                >
                  <ExternalLink className="w-2.5 h-2.5" /> Test
                </button>
              </div>
            ))}
            {testResult && (
              <pre className="p-2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] font-mono text-[10px] overflow-x-auto whitespace-pre-wrap">
                {`HTTP ${testResult.status}\n${testResult.text}`}
              </pre>
            )}
          </section>

          <section className="space-y-1.5 pt-3 border-t border-[var(--wf-border)]">
            <div className="flex items-center justify-between">
              <h3 className="text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
                Context Store
              </h3>
              <button
                type="button"
                onClick={onRefreshContext}
                className="flex items-center gap-1 text-[10px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]"
              >
                <RefreshCw className="w-2.5 h-2.5" /> Refresh
              </button>
            </div>
            <div className="flex items-center justify-between text-[10.5px] text-[var(--wf-text-muted)]">
              <span>flow</span>
              <button
                type="button"
                onClick={() => onClearContext('flow', activeTabId)}
                className="hover:text-red-400"
              >
                clear
              </button>
            </div>
            <pre className="p-2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] font-mono text-[10px] overflow-x-auto">
              {JSON.stringify(context.flow[activeTabId] || {}, null, 2)}
            </pre>
            <div className="flex items-center justify-between text-[10.5px] text-[var(--wf-text-muted)]">
              <span>global (includes live rtc, system &amp; app)</span>
              <button
                type="button"
                onClick={() => onClearContext('global')}
                className="hover:text-red-400"
                title="Clear custom global variables (live rtc/system/app stay active)"
              >
                clear custom
              </button>
            </div>
            <pre className="p-2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] font-mono text-[10px] overflow-x-auto max-h-72">
              {JSON.stringify(context.global, null, 2)}
            </pre>
          </section>

          <section className="space-y-1 pt-3 border-t border-[var(--wf-border)]">
            <h3 className="text-[10.5px] font-mono uppercase text-[var(--wf-text-subtle)]">
              Workspace Files ({snapshot.files.length})
            </h3>
            {snapshot.files.map((f) => (
              <button
                key={f.name}
                type="button"
                onClick={() => handleOpenFile(f.name)}
                className="w-full flex items-center justify-between px-2 py-1 rounded-[2px] hover:bg-[var(--wf-surface)]"
              >
                <span className="flex items-center gap-1.5 font-mono truncate">
                  <FileText className="w-3 h-3 text-[var(--wf-text-subtle)]" />
                  {f.name}
                </span>
                <span className="font-mono text-[10px] text-[var(--wf-text-subtle)] tabular-nums">
                  {f.size} B
                </span>
              </button>
            ))}
            {filePreview && (
              <pre className="p-2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] font-mono text-[10px] overflow-x-auto whitespace-pre-wrap">
                {filePreview.content}
              </pre>
            )}
          </section>
        </div>
      )}

      {/* AI CHAT PANEL */}
      {activePanel === 'ai' && (
        <AiChatPanel
          messages={aiMessages}
          onMessagesChange={setAiMessages}
          selectedNode={selectedNode}
          activeTabId={activeTabId}
          allNodesCount={allNodes.length}
          editable={editable}
          onApplyCodeToNode={handleApplyAiCode}
          onImportFlow={onImportFlow}
        />
      )}
    </aside>
  );
}
