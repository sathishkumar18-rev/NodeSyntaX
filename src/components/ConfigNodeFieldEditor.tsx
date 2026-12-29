import { Plus } from 'lucide-react';
import type { FlowNode, NodeDefinition, NodeFieldDef } from '../types/flow';
import { CodeEditor } from './CodeEditor';

function makeConfigId(): string {
  return Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10);
}

interface ConfigNodeFieldEditorProps {
  field: NodeFieldDef;
  selectedId: string;
  allNodes: FlowNode[];
  editable: boolean;
  compact?: boolean;
  onSelectId: (id: string) => void;
  onUpsertConfigNode: (cfgNode: FlowNode) => void;
}

export function ConfigNodeFieldEditor({
  field,
  selectedId,
  allNodes,
  editable,
  compact = false,
  onSelectId,
  onUpsertConfigNode,
}: ConfigNodeFieldEditorProps) {
  const configType = field.configType;
  const configFields = field.configFields || [];
  if (!configType) return null;

  const existingNodes = allNodes.filter((n) => n.type === configType);
  const activeCfg = existingNodes.find((n) => n.id === selectedId);

  const handleCreateNew = () => {
    const id = makeConfigId();
    const defaults: Record<string, unknown> = { name: `${configType} ${existingNodes.length + 1}` };
    for (const cf of configFields) {
      if (cf.key === 'name') continue;
      if (cf.default !== undefined) defaults[cf.key] = cf.default;
      else defaults[cf.key] = cf.type === 'boolean' ? false : '';
    }
    const created: FlowNode = {
      id,
      type: configType,
      ...defaults,
    };
    onUpsertConfigNode(created);
    onSelectId(id);
  };

  const updateCfgField = (key: string, value: unknown) => {
    if (!activeCfg) return;
    onUpsertConfigNode({ ...activeCfg, [key]: value });
  };

  const inputCls = compact
    ? 'w-full h-7 px-2 text-[11px] font-mono rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]'
    : 'w-full h-8 px-2 text-xs font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-border-strong)]';

  const labelCls = compact
    ? 'block text-[10px] font-mono uppercase text-[var(--wf-text-subtle)]'
    : 'block text-[11px] font-medium text-[var(--wf-text-muted)]';

  return (
    <div className="space-y-2 rounded-[3px] border border-[var(--wf-border-strong)] bg-[var(--wf-surface-subtle)] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className={labelCls}>
          {field.label}
          {field.required ? ' *' : ''}
        </label>
        <span className="text-[10px] font-mono text-[var(--wf-text-subtle)]">{configType}</span>
      </div>

      <div className="flex items-center gap-1.5">
        <select
          disabled={!editable}
          value={selectedId || ''}
          onChange={(e) => onSelectId(e.target.value)}
          className={`flex-1 min-w-0 ${inputCls}`}
        >
          <option value="">Select {configType}...</option>
          {existingNodes.map((cfg) => (
            <option key={cfg.id} value={cfg.id}>
              {cfg.name || cfg.label || cfg.id}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!editable}
          onClick={handleCreateNew}
          className="shrink-0 h-7 px-2 inline-flex items-center gap-1 rounded-[2px] border border-[var(--wf-terminal)] text-[10.5px] font-medium text-[var(--wf-terminal)] hover:bg-[var(--wf-surface)] disabled:opacity-40"
          title={`Create new ${configType}`}
        >
          <Plus className="w-3 h-3" />
          New
        </button>
      </div>

      {activeCfg && configFields.length > 0 && (
        <div className="pt-2 border-t border-[var(--wf-border)] space-y-2">
          <div className="text-[10px] font-mono uppercase text-[var(--wf-terminal)]">
            {configType} Settings
          </div>
          {configFields.map((cf) => {
            const val = activeCfg[cf.key];
            if (cf.type === 'boolean') {
              return (
                <label key={cf.key} className="flex items-center gap-2 cursor-pointer py-0.5">
                  <input
                    type="checkbox"
                    disabled={!editable}
                    checked={Boolean(val)}
                    onChange={(e) => updateCfgField(cf.key, e.target.checked)}
                    className="w-3.5 h-3.5 accent-[var(--wf-terminal)]"
                  />
                  <span className="text-[11px] text-[var(--wf-text)]">{cf.label}</span>
                </label>
              );
            }
            if (cf.type === 'select') {
              return (
                <div key={cf.key} className="space-y-0.5">
                  <label className={labelCls}>{cf.label}</label>
                  <select
                    disabled={!editable}
                    value={String(val ?? cf.default ?? '')}
                    onChange={(e) => updateCfgField(cf.key, e.target.value)}
                    className={inputCls}
                  >
                    {(cf.options || []).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              );
            }
            if (cf.type === 'number') {
              return (
                <div key={cf.key} className="space-y-0.5">
                  <label className={labelCls}>{cf.label}</label>
                  <input
                    type="number"
                    disabled={!editable}
                    value={val === undefined || val === null ? '' : String(val)}
                    placeholder={cf.placeholder}
                    onChange={(e) =>
                      updateCfgField(cf.key, e.target.value === '' ? '' : Number(e.target.value))
                    }
                    className={inputCls}
                  />
                </div>
              );
            }
            if (cf.type === 'json') {
              return (
                <div key={cf.key} className="space-y-0.5">
                  <label className={labelCls}>{cf.label}</label>
                  <CodeEditor
                    rows={4}
                    readOnly={!editable}
                    language="json"
                    value={typeof val === 'string' ? val : JSON.stringify(val ?? {}, null, 2)}
                    onChange={(nextText) => {
                      try {
                        updateCfgField(cf.key, JSON.parse(nextText));
                      } catch {
                        updateCfgField(cf.key, nextText);
                      }
                    }}
                  />
                </div>
              );
            }
            if (cf.type === 'textarea') {
              return (
                <div key={cf.key} className="space-y-0.5">
                  <label className={labelCls}>{cf.label}</label>
                  <textarea
                    rows={cf.rows || 3}
                    disabled={!editable}
                    value={String(val ?? '')}
                    placeholder={cf.placeholder}
                    onChange={(e) => updateCfgField(cf.key, e.target.value)}
                    className="w-full p-2 text-[11px] font-mono rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                  />
                </div>
              );
            }
            return (
              <div key={cf.key} className="space-y-0.5">
                <label className={labelCls}>
                  {cf.label}
                  {cf.required ? ' *' : ''}
                </label>
                <input
                  type={cf.type === 'password' ? 'password' : cf.type === 'color' ? 'color' : 'text'}
                  disabled={!editable}
                  value={String(val ?? '')}
                  placeholder={cf.placeholder}
                  onChange={(e) => updateCfgField(cf.key, e.target.value)}
                  className={inputCls}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface NpmPortsSummaryProps {
  def?: NodeDefinition;
  node: FlowNode;
  editable: boolean;
  onChangeOutputs: (count: number) => void;
}

export function NpmPortsSummary({ def, node, editable, onChangeOutputs }: NpmPortsSummaryProps) {
  if (!def || def.source !== 'npm') return null;
  const currentOutputs = Array.isArray(node.wires) ? node.wires.length : def.outputs;
  return (
    <div className="p-2.5 rounded-[3px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] space-y-2">
      <div className="flex items-center justify-between text-[10.5px] font-mono text-[var(--wf-text-subtle)]">
        <span className="uppercase">Package Ports</span>
        {def.packageName && <span className="truncate max-w-[180px]">{def.packageName}</span>}
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="flex items-center justify-between px-2 py-1 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)]">
          <span className="text-[var(--wf-text-muted)]">Inputs</span>
          <span className="font-mono font-semibold text-[var(--wf-text)]">{def.inputs}</span>
        </div>
        <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)]">
          <span className="text-[var(--wf-text-muted)]">Outputs</span>
          <input
            type="number"
            min={0}
            max={16}
            disabled={!editable}
            value={currentOutputs}
            onChange={(e) =>
              onChangeOutputs(Math.max(0, Math.min(16, Math.round(Number(e.target.value) || 0))))
            }
            className="w-12 h-5 px-1 text-right text-xs font-mono rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)]"
          />
        </div>
      </div>
      {((def.inputLabels && def.inputLabels.length > 0) ||
        (def.outputLabels && def.outputLabels.length > 0)) && (
        <div className="text-[10px] font-mono text-[var(--wf-text-subtle)] space-y-0.5">
          {def.inputLabels && def.inputLabels.length > 0 && (
            <div>In: {def.inputLabels.join(', ')}</div>
          )}
          {def.outputLabels && def.outputLabels.length > 0 && (
            <div>Out: {def.outputLabels.join(', ')}</div>
          )}
        </div>
      )}
    </div>
  );
}
