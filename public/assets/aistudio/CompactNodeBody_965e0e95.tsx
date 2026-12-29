import { NodeIcon } from './NodeIcon';

export type NodeStyleName = 'tab' | 'hex' | 'underline' | 'feature';

export const NODE_STYLES: { id: NodeStyleName; label: string }[] = [
  { id: 'tab', label: 'Tab' },
  { id: 'hex', label: 'Hex' },
  { id: 'underline', label: 'Line' },
  { id: 'feature', label: 'Card' },
];

const HEXAGON = 'polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)';

interface Props {
  style: NodeStyleName;
  color: string;
  textColor: string;
  icon: string;
  label: string;
  type: string;
}

export function CompactNodeBody({ style, color, textColor, icon, label, type }: Props) {
  if (style === 'feature') {
    return (
      <div
        className="w-full h-full flex items-center rounded-[6px] select-none text-white"
        style={{ background: `color-mix(in srgb, ${color} 68%, black)` }}
      >
        <div className="w-[52px] shrink-0 flex justify-center">
          <NodeIcon name={icon} className="w-6 h-6" />
        </div>
        <div
          className="flex-1 min-w-0 pl-3 pr-3 border-l border-white/35"
        >
          <div className="text-[9px] font-bold uppercase tracking-wide truncate text-white/75">
            {type}
          </div>
          <div className="text-[13px] leading-[17px] truncate" title={label}>
            {label}
          </div>
        </div>
      </div>
    );
  }

  if (style === 'hex') {
    return (
      <>
        <div className="w-full h-full p-[2px] select-none" style={{ clipPath: HEXAGON, background: color }}>
          <div
            className="w-full h-full flex items-center justify-center"
            style={{ clipPath: HEXAGON, background: `color-mix(in srgb, ${color} 30%, var(--wf-node-bg))` }}
          >
            <NodeIcon name={icon} className="w-4 h-4 text-[var(--wf-text)]" />
          </div>
        </div>
        <span className="absolute top-full left-1/2 -translate-x-1/2 mt-0.5 whitespace-nowrap text-[11px] font-medium text-[var(--wf-text)] pointer-events-none">
          {label}
        </span>
      </>
    );
  }

  if (style === 'tab') {
    return (
      <>
        <span
          className="absolute bottom-full left-0 h-[15px] px-2 flex items-center gap-1 rounded-t-[5px] text-[9px] font-semibold pointer-events-none"
          style={{ background: color, color: textColor }}
        >
          {type}
        </span>
        <div
          className="w-full h-full flex items-center gap-2 px-2.5 rounded-[4px] rounded-tl-none border bg-[var(--wf-node-bg)] select-none"
          style={{ borderColor: `color-mix(in srgb, ${color} 55%, var(--wf-node-border))` }}
        >
          <span className="flex shrink-0" style={{ color }}>
        <NodeIcon name={icon} className="w-4 h-4" />
      </span>
          <span className="truncate text-[12px] text-[var(--wf-text)]" title={label}>
            {label}
          </span>
        </div>
      </>
    );
  }

  return (
    <div
      className="w-full h-full flex items-center justify-center gap-2 px-2.5 rounded-[3px] bg-[var(--wf-node-bg)] border border-[var(--wf-node-border)] select-none"
      style={{ borderBottom: `4px solid ${color}` }}
    >
      <span className="flex shrink-0" style={{ color }}>
        <NodeIcon name={icon} className="w-4 h-4" />
      </span>
      <span className="truncate text-[12px] font-medium text-[var(--wf-text)]" title={label}>
        {label}
      </span>
    </div>
  );
}
