import type { DashboardLayoutWidgetConfig, DashboardWidgetState } from '../types/flow';

interface Props {
  widget: DashboardWidgetState;
  cfg: DashboardLayoutWidgetConfig;
  onChange: (patch: Partial<DashboardLayoutWidgetConfig>) => void;
}

type TextKey = 'unit' | 'buttonLabel' | 'onLabel' | 'offLabel';
type NumberKey = 'min' | 'max' | 'warnAt' | 'critAt';

const INPUT =
  'w-full h-8 px-2 text-xs rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]';
const LABEL = 'block space-y-1 text-[10.5px] text-[var(--wf-text-muted)]';

/** Settings that depend on the widget type. Empty fields fall back to the flow node. */
export function FlowWidgetSettings({ widget, cfg, onChange }: Props) {
  const { type } = widget;
  if (!['ui_gauge', 'ui_chart', 'ui_button', 'ui_switch'].includes(type)) return null;

  const text = (key: TextKey, label: string, placeholder: string) => (
    <label className={LABEL}>
      {label}
      <input
        type="text"
        maxLength={60}
        className={INPUT}
        value={cfg[key] ?? ''}
        placeholder={placeholder}
        onChange={(e) => onChange({ [key]: e.target.value || undefined })}
      />
    </label>
  );

  const number = (key: NumberKey, label: string, placeholder: string) => (
    <label className={LABEL}>
      {label}
      <input
        type="number"
        step="any"
        className={INPUT}
        value={cfg[key] ?? ''}
        placeholder={placeholder}
        onChange={(e) =>
          onChange({ [key]: e.target.value === '' ? undefined : Number(e.target.value) })
        }
      />
    </label>
  );

  const isGauge = type === 'ui_gauge';
  const low = cfg.min ?? (isGauge ? widget.min ?? 0 : undefined);
  const high = cfg.max ?? (isGauge ? widget.max ?? 100 : undefined);

  return (
    <div className="space-y-2 pt-3 border-t border-[var(--wf-border)]">
      <h3 className="text-xs font-semibold text-[var(--wf-text)]">
        {type.replace('ui_', '').replace(/^./, (c) => c.toUpperCase())} settings
      </h3>

      {(isGauge || type === 'ui_chart') && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {number('min', isGauge ? 'Minimum' : 'Y-axis minimum', isGauge ? String(widget.min ?? 0) : 'Auto')}
            {number('max', isGauge ? 'Maximum' : 'Y-axis maximum', isGauge ? String(widget.max ?? 100) : 'Auto')}
          </div>
          {low !== undefined && high !== undefined && low >= high && (
            <p role="alert" className="text-[10.5px] text-amber-400">
              Minimum must be lower than maximum. The default range is shown until then.
            </p>
          )}
          {text('unit', 'Unit', widget.unit || 'None')}
        </>
      )}

      {isGauge && (
        <div className="grid grid-cols-2 gap-2">
          {number('warnAt', 'Amber from', 'Auto')}
          {number('critAt', 'Red from', 'Auto')}
        </div>
      )}

      {type === 'ui_chart' && (
        <label className="flex items-center gap-2 text-xs text-[var(--wf-text)] cursor-pointer">
          <input
            type="checkbox"
            checked={cfg.showStats !== false}
            onChange={(e) => onChange({ showStats: e.target.checked ? undefined : false })}
            className="accent-[var(--wf-terminal)]"
          />
          Show min, average and max
        </label>
      )}

      {type === 'ui_button' && text('buttonLabel', 'Button text', cfg.title || widget.label)}

      {type === 'ui_switch' && (
        <div className="grid grid-cols-2 gap-2">
          {text('onLabel', 'Text when on', 'On')}
          {text('offLabel', 'Text when off', 'Off')}
        </div>
      )}
    </div>
  );
}
