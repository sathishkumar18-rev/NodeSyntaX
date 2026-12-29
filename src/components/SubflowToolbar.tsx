import { Activity, Edit3, Minus, Plus, Trash2 } from 'lucide-react';
import type { FlowNode } from '../types/flow';

interface SubflowToolbarProps {
  subflow: FlowNode;
  editable: boolean;
  onEditProperties: () => void;
  onSetInputCount: (count: 0 | 1) => void;
  onChangeOutputCount: (delta: -1 | 1) => void;
  onToggleStatus: () => void;
  onDeleteSubflow: () => void;
}

export function SubflowToolbar({
  subflow,
  editable,
  onEditProperties,
  onSetInputCount,
  onChangeOutputCount,
  onToggleStatus,
  onDeleteSubflow,
}: SubflowToolbarProps) {
  const inputCount = subflow.in?.length ? 1 : 0;
  const outputCount = subflow.out?.length || 0;
  const hasStatus = Boolean(subflow.status);

  return (
    <div className="h-9 shrink-0 flex items-center justify-between gap-3 px-3 border-b border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] select-none overflow-x-auto">
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onEditProperties}
          className="h-6 px-2.5 flex items-center gap-1.5 rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-panel)] text-[11.5px] font-medium text-[var(--wf-text)] hover:border-[var(--wf-terminal)] hover:text-[var(--wf-terminal)] transition-colors whitespace-nowrap"
        >
          <Edit3 className="w-3 h-3" />
          <span>Edit properties</span>
        </button>

        <span className="h-4 w-px bg-[var(--wf-border)] mx-0.5" aria-hidden="true" />

        {/* Inputs stepper (Node-RED supports 0 or 1 input on a subflow) */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-medium text-[var(--wf-text-muted)]">Inputs:</span>
          <div className="flex items-center rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-panel)] overflow-hidden">
            <button
              type="button"
              disabled={!editable || inputCount === 0}
              onClick={() => onSetInputCount(0)}
              aria-label="Set inputs to 0"
              className={`h-6 px-2 text-[11px] font-mono transition-colors ${
                inputCount === 0
                  ? 'bg-[var(--wf-surface)] text-[var(--wf-terminal)] font-semibold'
                  : 'text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
              } disabled:cursor-not-allowed`}
            >
              0
            </button>
            <button
              type="button"
              disabled={!editable || inputCount === 1}
              onClick={() => onSetInputCount(1)}
              aria-label="Set inputs to 1"
              className={`h-6 px-2 text-[11px] font-mono border-l border-[var(--wf-border)] transition-colors ${
                inputCount === 1
                  ? 'bg-[var(--wf-surface)] text-[var(--wf-terminal)] font-semibold'
                  : 'text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
              } disabled:cursor-not-allowed`}
            >
              1
            </button>
          </div>
        </div>

        <span className="h-4 w-px bg-[var(--wf-border)] mx-0.5" aria-hidden="true" />

        {/* Outputs stepper */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-medium text-[var(--wf-text-muted)]">Outputs:</span>
          <div className="flex items-center rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-panel)] overflow-hidden">
            <button
              type="button"
              disabled={!editable || outputCount === 0}
              onClick={() => onChangeOutputCount(-1)}
              title="Remove output"
              aria-label="Decrease subflow outputs"
              className="w-6 h-6 flex items-center justify-center text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)] disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="w-7 h-6 flex items-center justify-center text-[11px] font-mono font-semibold text-[var(--wf-text)] border-x border-[var(--wf-border)]">
              {outputCount}
            </span>
            <button
              type="button"
              disabled={!editable || outputCount >= 12}
              onClick={() => onChangeOutputCount(1)}
              title="Add output"
              aria-label="Increase subflow outputs"
              className="w-6 h-6 flex items-center justify-center text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)] disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>

        <span className="h-4 w-px bg-[var(--wf-border)] mx-0.5" aria-hidden="true" />

        <button
          type="button"
          disabled={!editable}
          onClick={onToggleStatus}
          className={`h-6 px-2.5 flex items-center gap-1.5 rounded-[2px] border text-[11.5px] font-medium transition-colors whitespace-nowrap ${
            hasStatus
              ? 'border-[var(--wf-terminal)] bg-[var(--wf-terminal)]/15 text-[var(--wf-terminal)]'
              : 'border-[var(--wf-border)] bg-[var(--wf-panel)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
          } disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          <Activity className="w-3 h-3" />
          <span>Status</span>
        </button>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <span className="hidden md:inline text-[10.5px] font-mono text-[var(--wf-text-subtle)]">
          subflow:{subflow.id.slice(0, 8)}
        </span>
        <button
          type="button"
          disabled={!editable}
          onClick={onDeleteSubflow}
          className="h-6 px-2.5 flex items-center gap-1.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-panel)] text-[11.5px] font-medium text-[var(--wf-text-muted)] hover:border-red-500 hover:text-red-400 disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
        >
          <Trash2 className="w-3 h-3" />
          <span>Delete subflow</span>
        </button>
      </div>
    </div>
  );
}
