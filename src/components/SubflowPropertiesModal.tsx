import { Boxes, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import type { FlowNode } from '../types/flow';

interface SubflowPropertiesModalProps {
  subflow: FlowNode;
  editable: boolean;
  onSave: (updated: FlowNode) => void;
  onClose: () => void;
}

const SUBFLOW_COLORS = [
  '#DDAA99',
  '#3FADB5',
  '#87A980',
  '#E2D96E',
  '#A6BBCF',
  '#C7E9C0',
  '#D8BFD8',
  '#F3B567',
];

export function SubflowPropertiesModal({
  subflow,
  editable,
  onSave,
  onClose,
}: SubflowPropertiesModalProps) {
  const [name, setName] = useState(String(subflow.name || 'Subflow'));
  const [category, setCategory] = useState(String(subflow.category || 'subflows'));
  const [color, setColor] = useState(String(subflow.color || '#DDAA99'));
  const [info, setInfo] = useState(String(subflow.info || ''));
  const [env, setEnv] = useState<Array<{ name: string; value: string; type: string }>>(
    Array.isArray(subflow.env) ? subflow.env.map((e) => ({ ...e })) : [],
  );

  const handleSave = () => {
    onSave({
      ...subflow,
      name: name.trim() || 'Subflow',
      category: category.trim() || 'subflows',
      color: color.trim() || '#DDAA99',
      info,
      env: env.filter((e) => e.name.trim().length > 0),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[min(540px,92vw)] max-h-[88vh] flex flex-col border border-[var(--wf-border-strong)] bg-[var(--wf-panel)] shadow-2xl rounded-[3px] overflow-hidden">
        <div className="flex items-center justify-between px-4 h-11 border-b border-[var(--wf-border)] shrink-0">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--wf-text)]">
            <Boxes className="w-4 h-4 text-[var(--wf-terminal)]" />
            <span>Edit subflow properties</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close subflow properties"
            className="w-6 h-6 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto wf-scroll">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--wf-text-muted)] mb-1">
                Name
              </span>
              <input
                type="text"
                disabled={!editable}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-8 px-2.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[12.5px] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)] disabled:opacity-50"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--wf-text-muted)] mb-1">
                Category
              </span>
              <input
                type="text"
                disabled={!editable}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="subflows"
                className="w-full h-8 px-2.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[12.5px] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)] disabled:opacity-50"
              />
            </label>
          </div>

          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--wf-text-muted)] mb-1.5">
              Node Color
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              {SUBFLOW_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  disabled={!editable}
                  onClick={() => setColor(hex)}
                  aria-label={`Color ${hex}`}
                  className={`w-6 h-6 rounded-[2px] border-2 transition-transform ${
                    color.toLowerCase() === hex.toLowerCase()
                      ? 'border-white scale-110'
                      : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
              <input
                type="text"
                disabled={!editable}
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-24 h-6 px-2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[11px] font-mono text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)] disabled:opacity-50"
              />
            </div>
          </div>

          <label className="block">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--wf-text-muted)] mb-1">
              Description / Info
            </span>
            <textarea
              rows={3}
              disabled={!editable}
              value={info}
              onChange={(e) => setInfo(e.target.value)}
              placeholder="Markdown or plain-text help describing this subflow..."
              className="w-full p-2.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[12px] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)] disabled:opacity-50 resize-y"
            />
          </label>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--wf-text-muted)]">
                Environment Variables
              </span>
              {editable && (
                <button
                  type="button"
                  onClick={() => setEnv((prev) => [...prev, { name: '', type: 'str', value: '' }])}
                  className="h-6 px-2 flex items-center gap-1 rounded-[2px] border border-[var(--wf-border)] text-[11px] font-medium text-[var(--wf-text)] hover:border-[var(--wf-terminal)] hover:text-[var(--wf-terminal)]"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add</span>
                </button>
              )}
            </div>
            {env.length === 0 ? (
              <div className="px-3 py-3 text-center text-[11.5px] text-[var(--wf-text-subtle)] border border-dashed border-[var(--wf-border)] rounded-[2px]">
                No environment variables defined
              </div>
            ) : (
              <div className="space-y-1.5">
                {env.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      disabled={!editable}
                      value={item.name}
                      onChange={(e) =>
                        setEnv((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row)),
                        )
                      }
                      placeholder="VAR_NAME"
                      className="w-32 h-7 px-2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[11.5px] font-mono text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                    />
                    <select
                      disabled={!editable}
                      value={item.type || 'str'}
                      onChange={(e) =>
                        setEnv((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, type: e.target.value } : row)),
                        )
                      }
                      className="h-7 px-1.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[11px] font-mono text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                    >
                      <option value="str">str</option>
                      <option value="num">num</option>
                      <option value="bool">bool</option>
                      <option value="json">json</option>
                    </select>
                    <input
                      type="text"
                      disabled={!editable}
                      value={item.value}
                      onChange={(e) =>
                        setEnv((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, value: e.target.value } : row)),
                        )
                      }
                      placeholder="default value"
                      className="flex-1 h-7 px-2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[11.5px] font-mono text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                    />
                    {editable && (
                      <button
                        type="button"
                        onClick={() => setEnv((prev) => prev.filter((_, i) => i !== idx))}
                        className="w-7 h-7 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:text-red-400 hover:bg-[var(--wf-surface)]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-2.5 border-t border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-7 px-3 rounded-[2px] border border-[var(--wf-border)] text-[12px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-surface)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!editable}
            onClick={handleSave}
            className="h-7 px-3.5 rounded-[2px] bg-[var(--wf-terminal)] text-black text-[12px] font-bold hover:brightness-105 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
