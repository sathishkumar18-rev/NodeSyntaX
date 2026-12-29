import { NodeIcon } from './NodeIcon';

export type NodeStyleName = 'hex' | 'underline' | 'feature';

export const NODE_STYLES: { id: NodeStyleName; label: string }[] = [
  { id: 'hex', label: 'Hex' },
  { id: 'underline', label: 'Line' },
  { id: 'feature', label: 'Card' },
];

export const HEXAGON = 'polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)';

interface Props {
  style: NodeStyleName;
  color: string;
  icon: string;
  label: string;
  type: string;
}

export function CompactNodeBody({ style, color, icon, label, type }: Props) {
  if (style === 'feature') {
    return (
      <div
        className="w-full h-full flex items-center rounded-[5px] select-none text-white"
        style={{ background: `color-mix(in srgb, ${color} 68%, black)` }}
      >
        <div className="w-[36px] shrink-0 flex justify-center">
          <NodeIcon name={icon} className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0 pl-2 pr-2.5 border-l border-white/30">
          <div className="text-[8px] leading-[10px] font-bold uppercase tracking-wide truncate text-white/75">
            {type}
          </div>
          <div className="text-[11.5px] leading-[14px] truncate" title={label}>
            {label}
          </div>
        </div>
      </div>
    );
  }

  if (style === 'hex') {
    return (
      <>
        <div className="w-full h-full p-[1.5px] select-none" style={{ clipPath: HEXAGON, background: color }}>
          <div
            className="w-full h-full flex items-center justify-center"
            style={{ clipPath: HEXAGON, background: `color-mix(in srgb, ${color} 30%, var(--wf-node-bg))` }}
          >
            <NodeIcon name={icon} className="w-3.5 h-3.5 text-[var(--wf-text)]" />
          </div>
        </div>
        <span className="absolute top-full left-1/2 -translate-x-1/2 mt-0.5 whitespace-nowrap text-[10px] leading-[12px] font-medium text-[var(--wf-text)] pointer-events-none">
          {label}
        </span>
      </>
    );
  }

  return (
    <div
      className="w-full h-full flex items-center justify-center gap-1.5 px-2 rounded-[3px] bg-[var(--wf-node-bg)] border border-[var(--wf-node-border)] select-none"
      style={{ borderBottom: `3px solid ${color}` }}
    >
      <span className="flex shrink-0" style={{ color }}>
        <NodeIcon name={icon} className="w-3.5 h-3.5" />
      </span>
      <span className="truncate text-[11px] font-medium text-[var(--wf-text)]" title={label}>
        {label}
      </span>
    </div>
  );
}
