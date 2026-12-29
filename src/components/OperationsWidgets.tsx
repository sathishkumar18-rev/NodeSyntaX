import { useMemo, useState, type ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  Clock,
  Cpu,
  Database,
  Globe,
  HardDrive,
  Info,
  Maximize2,
  Server,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';

export interface KpiStatCardProps {
  title: string;
  value: string | number;
  unit?: string;
  trend?: string;
  trendDir?: 'up' | 'down' | 'flat';
  subtitle?: string;
  accentColor?: string;
  icon?: ReactNode;
  onClick?: () => void;
}

export function KpiStatCard({
  title,
  value,
  unit,
  trend,
  trendDir = 'up',
  subtitle,
  accentColor = '#3b82f6',
  icon,
  onClick,
}: KpiStatCardProps) {
  const trendColor =
    trendDir === 'down'
      ? 'text-rose-400'
      : trendDir === 'up'
      ? 'text-emerald-400'
      : 'text-slate-400';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left rounded-xl border border-[#1f1f24] bg-[#0c0c0e] px-3.5 py-3 flex items-center justify-between gap-3 transition-colors ${
        onClick ? 'hover:border-[#363640] cursor-pointer' : 'cursor-default'
      }`}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="text-[12px] font-medium text-slate-400 truncate">{title}</div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-[24px] leading-none font-bold tracking-tight text-slate-100 tabular-nums">
            {value === null || value === undefined || value === '' ? '—' : String(value)}
          </span>
          {unit && <span className="text-xs font-medium text-slate-400">{unit}</span>}
        </div>
        {(trend || subtitle) && (
          <div className="flex items-center gap-1 text-[11px] pt-0.5 truncate">
            {trend && (
              <span className={`inline-flex items-center gap-0.5 font-medium tabular-nums ${trendColor}`}>
                {trendDir === 'up' && <ArrowUpRight className="w-3 h-3" />}
                {trendDir === 'down' && <ArrowDownRight className="w-3 h-3" />}
                {trend}
              </span>
            )}
            {subtitle && <span className="text-slate-500 truncate">{subtitle}</span>}
          </div>
        )}
      </div>
      <div
        className="w-11 h-11 rounded-lg shrink-0 flex items-center justify-center border border-white/5"
        style={{ backgroundColor: `${accentColor}22`, color: accentColor }}
      >
        {icon || <Activity className="w-5 h-5" />}
      </div>
    </button>
  );
}

export interface TrendPoint {
  label: string;
  value: number;
}

export function AreaTrendCard({
  title,
  points,
  unit = '',
  accentColor = '#7c5cff',
  timeRange,
  onChangeTimeRange,
}: {
  title: string;
  points: TrendPoint[];
  unit?: string;
  accentColor?: string;
  timeRange?: '24h' | '7d' | '30d';
  onChangeTimeRange?: (range: '24h' | '7d' | '30d') => void;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const W = 520;
  const H = 200;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const { coords, maxVal, minVal, areaPath, linePath, yTicks } = useMemo(() => {
    const safe = points.length > 0 ? points : [{ label: 'Now', value: 0 }];
    const vals = safe.map((p) => p.value);
    const rawMin = Math.min(...vals, 0);
    const rawMax = Math.max(...vals, 10);
    const span = rawMax - rawMin || 1;
    const niceMax = Math.ceil((rawMax + span * 0.12) / 10) * 10 || 10;
    const niceMin = rawMin < 0 ? Math.floor(rawMin / 10) * 10 : 0;
    const range = niceMax - niceMin || 1;

    const pts = safe.map((p, i) => ({
      ...p,
      x: padL + (safe.length === 1 ? plotW / 2 : (i / (safe.length - 1)) * plotW),
      y: padT + plotH - ((p.value - niceMin) / range) * plotH,
    }));

    let line = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const midX = (a.x + b.x) / 2;
      line += ` C ${midX} ${a.y}, ${midX} ${b.y}, ${b.x} ${b.y}`;
    }
    const area = `${line} L ${pts[pts.length - 1].x} ${padT + plotH} L ${pts[0].x} ${padT + plotH} Z`;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) => ({
      y: padT + plotH - r * plotH,
      val: Math.round(niceMin + r * range),
    }));

    return { coords: pts, maxVal: niceMax, minVal: niceMin, areaPath: area, linePath: line, yTicks: ticks };
  }, [points, plotH, plotW]);

  const active = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : null;
  const gradId = `ops-area-${title.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'trend'}`;

  return (
    <div className="rounded-xl border border-[#1f1f24] bg-[#0c0c0e] p-4 flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 mb-2">
        <h3 className="text-[13px] font-semibold text-slate-100 truncate">{title}</h3>
        {onChangeTimeRange && timeRange && (
          <div className="flex items-center gap-0.5 rounded-md border border-[#24242a] bg-[#050506] p-0.5">
            {(['24h', '7d', '30d'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onChangeTimeRange(r)}
                className={`px-2 py-0.5 text-[10.5px] font-medium rounded transition-colors ${
                  timeRange === r
                    ? 'bg-[#222228] text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {r === '24h' ? '24H' : r === '7d' ? '7D' : '30D'}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="relative flex-1 min-h-[156px] flex items-center">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-full max-h-[180px] overflow-visible"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accentColor} stopOpacity="0.42" />
              <stop offset="100%" stopColor={accentColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {yTicks.map((t) => (
            <g key={t.val}>
              <line
                x1={padL}
                x2={W - padR}
                y1={t.y}
                y2={t.y}
                stroke="#1c1c21"
                strokeDasharray="3 4"
              />
              <text
                x={padL - 8}
                y={t.y + 3}
                textAnchor="end"
                fill="#64748b"
                fontSize={10}
                className="font-mono tabular-nums"
              >
                {t.val}
              </text>
            </g>
          ))}

          {coords.length > 0 && (
            <>
              <path d={areaPath} fill={`url(#${gradId})`} />
              <path
                d={linePath}
                fill="none"
                stroke={accentColor}
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {coords.map((pt, idx) => (
            <g key={`${pt.label}-${idx}`}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={hoverIdx === idx ? 5 : 3}
                fill={hoverIdx === idx ? '#ffffff' : accentColor}
                stroke={accentColor}
                strokeWidth={hoverIdx === idx ? 2.5 : 1.5}
                className="transition-all"
              />
              <text
                x={pt.x}
                y={H - 8}
                textAnchor="middle"
                fill={hoverIdx === idx ? '#e2e8f0' : '#64748b'}
                fontSize={10}
                className="font-sans"
              >
                {pt.label}
              </text>
              <rect
                x={pt.x - Math.max(18, plotW / Math.max(coords.length * 2, 2))}
                y={padT}
                width={Math.max(36, plotW / Math.max(coords.length, 1))}
                height={plotH + padB}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            </g>
          ))}

          {active && (
            <g transform={`translate(${Math.min(W - 108, Math.max(padL, active.x - 46))}, ${Math.max(2, active.y - 42)})`}>
              <rect width={96} height={34} rx={6} fill="#18181b" stroke="#363640" strokeWidth={1} />
              <text x={48} y={14} textAnchor="middle" fill="#94a3b8" fontSize={9.5}>
                {active.label}
              </text>
              <text x={48} y={27} textAnchor="middle" fill="#f8fafc" fontSize={11} fontWeight={600} className="font-mono tabular-nums">
                {active.value.toFixed(active.value % 1 === 0 ? 0 : 1)}{unit}
              </text>
            </g>
          )}
        </svg>
        <span className="sr-only">{minVal} to {maxVal}</span>
      </div>
    </div>
  );
}

export interface DonutSlice {
  label: string;
  value: number;
  color?: string;
}

const DEFAULT_DONUT_COLORS = ['#ef4444', '#f97316', '#6366f1', '#3b82f6', '#22c55e', '#14b8a6'];

export function DonutDistributionCard({
  title,
  slices,
  centerCaption = 'Total',
}: {
  title: string;
  slices: DonutSlice[];
  centerCaption?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const clean = useMemo(
    () =>
      slices
        .filter((s) => Number(s.value) > 0)
        .map((s, i) => ({
          ...s,
          value: Number(s.value),
          color: s.color || DEFAULT_DONUT_COLORS[i % DEFAULT_DONUT_COLORS.length],
        })),
    [slices],
  );
  const total = clean.reduce((sum, s) => sum + s.value, 0);
  const r = 52;
  const C = 2 * Math.PI * r;

  let acc = 0;
  const arcs = clean.map((s) => {
    const frac = total > 0 ? s.value / total : 0;
    const len = frac * C;
    const offset = -acc * C;
    acc += frac;
    return { ...s, len, offset, pct: total > 0 ? Math.round(frac * 100) : 0 };
  });

  const active = hoverIdx !== null && arcs[hoverIdx] ? arcs[hoverIdx] : null;

  return (
    <div className="rounded-xl border border-[#1f1f24] bg-[#0c0c0e] p-4 flex flex-col h-full">
      <h3 className="text-[13px] font-semibold text-slate-100 mb-3 truncate">{title}</h3>
      {clean.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-xs text-slate-500 min-h-[146px]">
          Waiting for distribution data.
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-between gap-4 min-h-[146px]">
          <div className="relative w-[136px] h-[136px] shrink-0 mx-auto">
            <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
              <circle cx={70} cy={70} r={r} fill="none" stroke="#1c1c21" strokeWidth={18} />
              {arcs.map((a, idx) => (
                <circle
                  key={`${a.label}-${idx}`}
                  cx={70}
                  cy={70}
                  r={r}
                  fill="none"
                  stroke={a.color}
                  strokeWidth={hoverIdx === idx ? 22 : 18}
                  strokeDasharray={`${Math.max(0, a.len - 2)} ${C}`}
                  strokeDashoffset={a.offset}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  className="transition-all cursor-pointer"
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-[22px] font-bold text-slate-100 tabular-nums leading-none">
                {active ? active.value : total}
              </span>
              <span className="text-[10.5px] text-slate-400 mt-1 max-w-[82px] truncate text-center">
                {active ? active.label : centerCaption}
              </span>
            </div>
          </div>

          <div className="flex-1 min-w-0 space-y-2 pr-1">
            {arcs.slice(0, 6).map((a, idx) => (
              <div
                key={`${a.label}-${idx}`}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
                className={`flex items-center justify-between gap-2 text-[11.5px] px-1.5 py-0.5 rounded transition-colors cursor-default ${
                  hoverIdx === idx ? 'bg-white/5' : ''
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: a.color }}
                  />
                  <span className="text-slate-300 truncate">{a.label}</span>
                </div>
                <span className="font-mono text-slate-400 tabular-nums shrink-0">{a.pct}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export interface MapHotspot {
  label: string;
  lat: number;
  lng: number;
  count: number;
  severity: 'high' | 'medium' | 'low' | 'info';
}

const SEV_COLOR: Record<MapHotspot['severity'], string> = {
  high: '#ef4444',
  medium: '#f59e0b',
  low: '#22c55e',
  info: '#3b82f6',
};

function projectLatLng(lat: number, lng: number): { x: number; y: number } {
  // Simple equirectangular projection inside 600x260 canvas
  const x = ((lng + 180) / 360) * 580 + 10;
  const y = ((82 - lat) / 145) * 236 + 12;
  return { x: Math.max(16, Math.min(584, x)), y: Math.max(16, Math.min(244, y)) };
}

// Stylized crisp continent silhouettes (equirectangular, matching projectLatLng)
const WORLD_CONTINENTS = [
  // North America
  'M 42 54 L 78 36 L 138 30 L 178 48 L 194 74 L 166 96 L 154 114 L 138 122 L 132 138 L 116 146 L 98 124 L 84 102 L 62 92 L 42 74 Z',
  // Greenland
  'M 192 24 L 228 20 L 238 40 L 214 56 L 192 48 Z',
  // South America
  'M 148 148 L 182 152 L 204 176 L 192 206 L 176 234 L 164 238 L 154 206 L 144 176 Z',
  // Europe
  'M 272 44 L 318 36 L 348 48 L 352 72 L 328 84 L 298 86 L 278 76 L 266 64 Z',
  // Africa
  'M 272 98 L 318 96 L 346 112 L 362 142 L 348 178 L 328 212 L 306 206 L 294 176 L 278 148 L 266 122 Z',
  // Asia
  'M 346 42 L 428 34 L 512 46 L 542 74 L 522 108 L 494 128 L 468 144 L 442 136 L 418 148 L 392 126 L 364 118 L 342 96 Z',
  // Japan / Indonesia hints
  'M 512 96 L 524 88 L 530 100 L 518 106 Z',
  'M 466 154 L 498 158 L 518 168 L 486 168 Z',
  // Australia
  'M 476 184 L 526 180 L 546 202 L 534 224 L 492 222 L 474 204 Z',
];

export function WorldHotspotMapCard({
  title,
  hotspots,
  onExpand,
}: {
  title: string;
  hotspots: MapHotspot[];
  onExpand?: () => void;
}) {
  const [hovered, setHovered] = useState<MapHotspot | null>(null);
  const [expanded, setExpanded] = useState(false);

  const renderMapSvg = (tall = false) => (
    <div className={`relative w-full ${tall ? 'h-[420px]' : 'h-[164px]'}`}>
      <svg viewBox="0 0 600 260" className="w-full h-full">
        <defs>
          <pattern id="ops-map-dots" width="12" height="12" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="0.8" fill="#232328" />
          </pattern>
        </defs>
        <rect width="600" height="260" rx="8" fill="#060607" />
        <rect width="600" height="260" rx="8" fill="url(#ops-map-dots)" opacity="0.65" />

        {WORLD_CONTINENTS.map((d, i) => (
          <path
            key={i}
            d={d}
            fill="#16161a"
            stroke="#2c2c34"
            strokeWidth={0.9}
            strokeLinejoin="round"
          />
        ))}

        {hotspots.map((hs, idx) => {
          const { x, y } = projectLatLng(hs.lat, hs.lng);
          const color = SEV_COLOR[hs.severity] || '#3b82f6';
          const radius = Math.min(18, Math.max(6, 5 + Math.log2(hs.count + 1) * 2.4));
          return (
            <g
              key={`${hs.label}-${idx}`}
              transform={`translate(${x}, ${y})`}
              onMouseEnter={() => setHovered(hs)}
              onMouseLeave={() => setHovered(null)}
              className="cursor-pointer"
            >
              <circle r={radius * 1.4} fill={color} opacity={0.18} />
              <circle r={radius * 0.85} fill={color} opacity={0.38} />
              <circle r={3.6} fill={color} stroke="#ffffff" strokeWidth={0.9} />
            </g>
          );
        })}
      </svg>

      {hovered && (
        <div className="pointer-events-none absolute top-2 right-2 rounded-lg border border-[#363640] bg-[#141417]/95 px-2.5 py-1.5 shadow-xl text-[11px]">
          <div className="font-semibold text-slate-100">{hovered.label}</div>
          <div className="flex items-center gap-2 text-slate-400 mt-0.5 tabular-nums">
            <span className="capitalize" style={{ color: SEV_COLOR[hovered.severity] }}>
              {hovered.severity}
            </span>
            <span>·</span>
            <span>{hovered.count} events</span>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="rounded-xl border border-[#1f1f24] bg-[#0c0c0e] p-4 flex flex-col h-full">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h3 className="text-[13px] font-semibold text-slate-100 truncate">{title}</h3>
          <button
            type="button"
            onClick={() => (onExpand ? onExpand() : setExpanded(true))}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#26262c] bg-[#0b0b0d] hover:border-[#44444f] text-[10.5px] font-medium text-slate-300 transition-colors shrink-0"
          >
            <Maximize2 className="w-3 h-3" />
            View Map
          </button>
        </div>

        <div className="flex-1 flex flex-col justify-between gap-2">
          {renderMapSvg(false)}
          <div className="flex items-center gap-4 text-[10.5px] text-slate-400 pt-1">
            {(['high', 'medium', 'low', 'info'] as const).map((lvl) => (
              <span key={lvl} className="inline-flex items-center gap-1.5 capitalize">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: SEV_COLOR[lvl] }} />
                {lvl}
              </span>
            ))}
          </div>
        </div>
      </div>

      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-6"
          onClick={() => setExpanded(false)}
        >
          <div
            className="w-full max-w-4xl rounded-xl border border-[#2c2c34] bg-[#0c0c0e] p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-400" />
                <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="w-8 h-8 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-white/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderMapSvg(true)}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {hotspots.slice(0, 8).map((hs, i) => (
                <div key={i} className="rounded-lg border border-[#1f1f24] bg-[#08080a] px-3 py-2 text-xs flex items-center justify-between">
                  <span className="text-slate-300 truncate">{hs.label}</span>
                  <span className="font-mono tabular-nums font-semibold" style={{ color: SEV_COLOR[hs.severity] }}>
                    {hs.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export interface AlertFeedItem {
  id: string;
  title: string;
  subtitle: string;
  time: string;
  severity: 'high' | 'medium' | 'low' | 'info';
}

export function RecentAlertsFeedCard({
  title,
  items,
  onViewAll,
  onSelectAlert,
  maxItems = 5,
}: {
  title: string;
  items: AlertFeedItem[];
  onViewAll?: () => void;
  onSelectAlert?: (item: AlertFeedItem) => void;
  maxItems?: number;
}) {
  const iconBySev = (sev: AlertFeedItem['severity']) => {
    if (sev === 'high') return <ShieldAlert className="w-4 h-4 text-rose-400" />;
    if (sev === 'medium') return <AlertTriangle className="w-4 h-4 text-amber-400" />;
    if (sev === 'low') return <Bell className="w-4 h-4 text-emerald-400" />;
    return <Info className="w-4 h-4 text-blue-400" />;
  };

  const labelStyleBySev: Record<AlertFeedItem['severity'], string> = {
    high: 'text-rose-400 bg-rose-500/12 border-rose-500/25',
    medium: 'text-amber-400 bg-amber-500/12 border-amber-500/25',
    low: 'text-emerald-400 bg-emerald-500/12 border-emerald-500/25',
    info: 'text-blue-400 bg-blue-500/12 border-blue-500/25',
  };

  const shown = items.slice(0, maxItems);

  return (
    <div className="rounded-xl border border-[#1f1f24] bg-[#0c0c0e] p-4 flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="text-[13px] font-semibold text-slate-100 truncate">{title}</h3>
        {onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="px-2.5 py-1 rounded-md border border-[#26262c] bg-[#0b0b0d] hover:border-[#44444f] text-[10.5px] font-medium text-slate-300 transition-colors"
          >
            View All
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-xs text-slate-500 min-h-[140px]">
          No alerts matching current filter.
        </div>
      ) : (
        <div className="flex-1 space-y-2.5 overflow-y-auto wf-scroll">
          {shown.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectAlert?.(item)}
              className={`w-full text-left flex items-center gap-3 p-2 rounded-lg border border-transparent hover:border-[#26262c] hover:bg-white/[0.025] transition-colors ${
                onSelectAlert ? 'cursor-pointer' : 'cursor-default'
              }`}
            >
              <div
                className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center"
                style={{ backgroundColor: `${SEV_COLOR[item.severity]}1c` }}
              >
                {iconBySev(item.severity)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-medium text-slate-100 truncate">{item.title}</div>
                <div className="text-[10.5px] text-slate-500 truncate">{item.subtitle}</div>
              </div>
              <div className="shrink-0 flex flex-col items-end gap-1">
                <span className="text-[10px] font-mono text-slate-500 tabular-nums">{item.time}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold capitalize border ${
                    labelStyleBySev[item.severity]
                  }`}
                >
                  {item.severity}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export interface RankedBarItem {
  name: string;
  value: number;
  color?: string;
}

const DEFAULT_BAR_COLORS = ['#ef4444', '#f59e0b', '#eab308', '#22c55e', '#3b82f6'];

function assetIcon(idx: number) {
  if (idx === 0) return <Server className="w-3.5 h-3.5 text-indigo-400" />;
  if (idx === 1) return <Globe className="w-3.5 h-3.5 text-blue-400" />;
  if (idx === 2) return <Database className="w-3.5 h-3.5 text-cyan-400" />;
  if (idx === 3) return <HardDrive className="w-3.5 h-3.5 text-emerald-400" />;
  return <Cpu className="w-3.5 h-3.5 text-slate-400" />;
}

export function RankedBarListCard({
  title,
  items,
  onViewAll,
  maxItems = 5,
}: {
  title: string;
  items: RankedBarItem[];
  onViewAll?: () => void;
  maxItems?: number;
}) {
  const shown = items.slice(0, maxItems);
  const maxVal = Math.max(...shown.map((i) => Number(i.value) || 0), 1);

  return (
    <div className="rounded-xl border border-[#1f1f24] bg-[#0c0c0e] p-4 flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="text-[13px] font-semibold text-slate-100 truncate">{title}</h3>
        {onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="px-2.5 py-1 rounded-md border border-[#26262c] bg-[#0b0b0d] hover:border-[#44444f] text-[10.5px] font-medium text-slate-300 transition-colors"
          >
            View All
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-xs text-slate-500 min-h-[140px]">
          Waiting for asset data.
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-center space-y-2.5">
          {shown.map((item, idx) => {
            const pct = Math.max(4, Math.round(((Number(item.value) || 0) / maxVal) * 100));
            const color = item.color || DEFAULT_BAR_COLORS[idx % DEFAULT_BAR_COLORS.length];
            return (
              <div key={`${item.name}-${idx}`} className="flex items-center gap-2.5">
                <div className="w-6 h-6 rounded-md bg-white/[0.04] flex items-center justify-center shrink-0">
                  {assetIcon(idx)}
                </div>
                <span className="w-32 text-[11.5px] font-medium text-slate-300 truncate shrink-0">
                  {item.name}
                </span>
                <div className="flex-1 h-2 rounded-full bg-[#1b1b20] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${pct}%`, backgroundColor: color }}
                  />
                </div>
                <span className="w-8 text-right font-mono text-[11px] font-semibold text-slate-300 tabular-nums shrink-0">
                  {item.value}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function PostureRingCard({
  title,
  score,
  statusLabel,
  description,
  buttonLabel = 'View Recommendations',
  accentColor,
  onAction,
}: {
  title: string;
  score: number;
  statusLabel?: string;
  description?: string;
  buttonLabel?: string;
  accentColor?: string;
  onAction?: () => void;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  const r = 48;
  const C = 2 * Math.PI * r;
  const offset = C * (1 - clamped / 100);
  const autoColor = clamped >= 75 ? '#2dd4bf' : clamped >= 50 ? '#f59e0b' : '#ef4444';
  const stroke = accentColor || autoColor;
  const rating = statusLabel || (clamped >= 80 ? 'Optimal' : clamped >= 65 ? 'Good' : clamped >= 45 ? 'Fair' : 'Action');

  return (
    <div className="rounded-xl border border-[#1f1f24] bg-[#0c0c0e] p-4 flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="text-[13px] font-semibold text-slate-100 truncate">{title}</h3>
        <ShieldCheck className="w-4 h-4 text-teal-400/80 shrink-0" />
      </div>

      <div className="flex-1 flex items-center gap-5 min-h-[136px]">
        <div className="relative w-[124px] h-[124px] shrink-0">
          <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
            <circle cx={60} cy={60} r={r} fill="none" stroke="#1c1c21" strokeWidth={11} />
            <circle
              cx={60}
              cy={60}
              r={r}
              fill="none"
              stroke={stroke}
              strokeWidth={11}
              strokeDasharray={C}
              strokeDashoffset={offset}
              strokeLinecap="round"
              style={{ transition: 'stroke-dashoffset 400ms ease-out' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[24px] font-bold text-slate-100 tabular-nums leading-none">
              {clamped}%
            </span>
            <span className="text-[11px] font-medium mt-1" style={{ color: stroke }}>
              {rating}
            </span>
          </div>
        </div>

        <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
          <p className="text-[11.5px] leading-relaxed text-slate-400">
            {description || 'All connected flows and monitoring checks are reporting healthy telemetry.'}
          </p>
          {onAction && (
            <button
              type="button"
              onClick={onAction}
              className="w-full h-8 px-3 rounded-md border border-[#34343d] bg-[#18181c] hover:bg-[#242429] text-[11px] font-medium text-zinc-200 transition-colors"
            >
              {buttonLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export interface TimelineEventItem {
  id?: string;
  time: string;
  title: string;
  status: string;
  severity?: 'high' | 'medium' | 'low' | 'info';
}

export function EventsTimelineCard({
  title,
  events,
}: {
  title: string;
  events: TimelineEventItem[];
}) {
  return (
    <div className="rounded-xl border border-[#1f1f24] bg-[#0c0c0e] px-4 py-3 flex flex-col">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-blue-400" />
          <h3 className="text-[13px] font-semibold text-slate-100">{title}</h3>
        </div>
        <span className="text-[10.5px] text-slate-500 font-mono tabular-nums">
          {events.length} recent events
        </span>
      </div>

      {events.length === 0 ? (
        <div className="py-5 text-center text-xs text-slate-500">
          Waiting for timeline events.
        </div>
      ) : (
        <div className="relative overflow-x-auto wf-scroll pb-0.5">
          <div className="relative min-w-[640px] flex items-start justify-between gap-3 px-2 pt-1.5">
            {/* Horizontal connecting line */}
            <div className="absolute left-6 right-6 top-[16px] h-[2px] bg-[#26262c]" />
            {events.slice(0, 6).map((ev, idx) => {
              const color = SEV_COLOR[ev.severity || 'info'];
              return (
                <div
                  key={ev.id || `${ev.time}-${idx}`}
                  className="relative z-10 flex-1 min-w-[100px] flex flex-col items-center text-center"
                >
                  <div
                    className="w-5 h-5 rounded-full border-2 flex items-center justify-center bg-[#0c0c0e] mb-2.5"
                    style={{ borderColor: color }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                    {ev.time}
                  </span>
                  <span className="text-[11.5px] font-medium text-slate-200 mt-0.5 line-clamp-1">
                    {ev.title}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5 truncate max-w-[140px]">
                    {ev.status}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
