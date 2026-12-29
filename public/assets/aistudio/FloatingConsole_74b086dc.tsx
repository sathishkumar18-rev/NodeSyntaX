import { Terminal, Trash2, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { DebugMessage } from '../types/flow';
import type { TrafficEvent } from './RightSidebar';

interface FloatingConsoleProps {
  debugMessages: DebugMessage[];
  trafficEvents: TrafficEvent[];
  nodeCount: number;
  flowCount: number;
  onClear: () => void;
  onClose: () => void;
}

function formatMsgPreview(val: unknown): string {
  if (val === undefined) return 'undefined';
  if (typeof val === 'string') return val.length > 160 ? `${val.slice(0, 160)}…` : val;
  try {
    const s = JSON.stringify(val);
    return s.length > 160 ? `${s.slice(0, 160)}…` : s;
  } catch {
    return String(val);
  }
}

export function FloatingConsole({
  debugMessages,
  trafficEvents,
  nodeCount,
  flowCount,
  onClear,
  onClose,
}: FloatingConsoleProps) {
  const [pos, setPos] = useState({ right: 20, top: 20 });
  const dragRef = useRef<{ startX: number; startY: number; origRight: number; origTop: number } | null>(
    null,
  );

  const onHeaderMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origRight: pos.right,
      origTop: pos.top,
    };
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const dx = ev.clientX - dragRef.current.startX;
      const dy = ev.clientY - dragRef.current.startY;
      setPos({
        right: Math.max(8, dragRef.current.origRight - dx),
        top: Math.max(8, dragRef.current.origTop + dy),
      });
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const recentDebug = debugMessages.slice(0, 30);

  return (
    <div
      style={{ right: pos.right, top: pos.top }}
      className="fixed z-40 w-[390px] max-w-[90vw] rounded-[6px] border border-[#3e3e42] bg-[#1e1e1e]/95 shadow-[0_14px_38px_rgba(0,0,0,0.62)] overflow-hidden backdrop-blur-sm"
    >
      <div
        onMouseDown={onHeaderMouseDown}
        className="h-8 px-3 flex items-center justify-between gap-2 bg-[#2a2a2c] border-b border-[#3a3a3e] cursor-move select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-[var(--wf-terminal)] shrink-0" />
          <span className="text-[11.5px] font-semibold text-[#e5e7eb] truncate">
            Real-time server console
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onClear}
            title="Clear console output"
            className="w-6 h-6 flex items-center justify-center rounded-[3px] text-[#9ca3af] hover:text-amber-400 hover:bg-white/10 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close console"
            className="w-6 h-6 flex items-center justify-center rounded-[3px] text-[#9ca3af] hover:text-red-400 hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="p-2.5 max-h-[260px] overflow-y-auto wf-scroll font-mono text-[10.5px] leading-[1.45] text-[#d4d4d4] space-y-1">
        <div className="text-[#9ca3af] border-b border-[#333] pb-1.5 mb-1.5">
          <div>&gt; NodeSyntaX Runtime Console</div>
          <div className="text-[#7e8590]">
            Flows: {flowCount} | Nodes: {nodeCount} | Traffic events: {trafficEvents.length}
          </div>
        </div>

        {recentDebug.length === 0 ? (
          <div className="text-[#6b7280] py-3 text-center">
            Waiting for debug messages… Trigger any flow node to stream live output here.
          </div>
        ) : (
          recentDebug.map((m) => (
            <div
              key={m.id}
              className="py-1 px-1.5 rounded-[3px] bg-[#252526] border border-[#323234]"
            >
              <div className="flex items-center justify-between gap-2 text-[9.5px] mb-0.5">
                <span
                  className={`font-semibold truncate ${
                    m.level === 'error'
                      ? 'text-red-400'
                      : m.level === 'warn'
                      ? 'text-amber-400'
                      : 'text-[#4ade80]'
                  }`}
                >
                  {m.nodeName || m.nodeType}
                </span>
                <span className="text-[#6b7280] shrink-0">{m.timestamp}</span>
              </div>
              <div className="text-[#e5e7eb] break-all whitespace-pre-wrap">
                {formatMsgPreview(m.payload)}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
