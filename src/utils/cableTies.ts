import type { CableTie } from '../types/flow';

export interface Point2D {
  x: number;
  y: number;
}

export interface WireEndpointInfo {
  key: string;
  p1: Point2D;
  p2: Point2D;
}

export interface ResolvedCableTie {
  tie: CableTie;
  liveWires: string[];
  tangent: Point2D;
  normal: Point2D;
  angleDeg: number; // angle of the tie collar itself (perpendicular to bundle)
  collarWidth: number;
  laneOffsets: Map<string, number>;
}

export const CABLE_TIE_LANE_SPACING = 3.4;

function normalize(vx: number, vy: number): Point2D {
  const len = Math.hypot(vx, vy);
  if (len < 1e-4) return { x: 1, y: 0 };
  return { x: vx / len, y: vy / len };
}

/**
 * Resolves live cable tie geometry (tangent, perpendicular normal, lane order,
 * collar width) from the current positions of the nodes connected by each tie.
 */
export function resolveCableTies(
  cableTies: CableTie[],
  wireMap: Map<string, WireEndpointInfo>,
): ResolvedCableTie[] {
  const resolved: ResolvedCableTie[] = [];

  for (const tie of cableTies) {
    const live = tie.wires.filter((k) => wireMap.has(k));
    if (live.length < 2) continue;

    let sx = 0;
    let sy = 0;
    let dx = 0;
    let dy = 0;
    for (const k of live) {
      const w = wireMap.get(k)!;
      sx += w.p1.x;
      sy += w.p1.y;
      dx += w.p2.x;
      dy += w.p2.y;
    }
    sx /= live.length;
    sy /= live.length;
    dx /= live.length;
    dy /= live.length;

    const tangent = normalize(dx - sx, dy - sy);
    const normal = { x: -tangent.y, y: tangent.x };

    // Order lanes cleanly by target position projected onto bundle normal so strands stay parallel and untangled.
    const sorted = [...live].sort((a, b) => {
      const wa = wireMap.get(a)!;
      const wb = wireMap.get(b)!;
      const pa = wa.p2.x * normal.x + wa.p2.y * normal.y;
      const pb = wb.p2.x * normal.x + wb.p2.y * normal.y;
      return pa - pb;
    });

    const laneOffsets = new Map<string, number>();
    const count = sorted.length;
    sorted.forEach((key, idx) => {
      laneOffsets.set(key, (idx - (count - 1) / 2) * CABLE_TIE_LANE_SPACING);
    });

    const bundleAngle = Math.atan2(tangent.y, tangent.x) * (180 / Math.PI);
    resolved.push({
      tie,
      liveWires: sorted,
      tangent,
      normal,
      angleDeg: bundleAngle + 90,
      collarWidth: Math.max(12, count * CABLE_TIE_LANE_SPACING + 6),
      laneOffsets,
    });
  }

  return resolved;
}

/**
 * Generates a smooth C1 cubic Bezier SVG path through source -> tie(s) -> target
 * so bundled wires pinch tightly side-by-side through each cable-tie collar and
 * fan out naturally to their ports without kinks or backward loops.
 */
export function buildBundledWirePath(
  wire: WireEndpointInfo,
  tiesForWire: ResolvedCableTie[],
  fallbackBezier: (x1: number, y1: number, x2: number, y2: number) => string,
): { path: string; mid: Point2D; waypoints: Point2D[] } {
  if (tiesForWire.length === 0) {
    const { p1, p2 } = wire;
    const dx = Math.abs(p2.x - p1.x);
    const c = p2.x < p1.x ? Math.max(60, Math.min(140, Math.abs(p2.y - p1.y) * 0.4 + 40)) : Math.max(46, Math.min(180, dx * 0.55));
    const cx1 = p1.x + c;
    const cx2 = p2.x - c;
    return {
      path: fallbackBezier(p1.x, p1.y, p2.x, p2.y),
      mid: {
        x: (p1.x + 3 * cx1 + 3 * cx2 + p2.x) / 8,
        y: (p1.y + 3 * p1.y + 3 * p2.y + p2.y) / 8,
      },
      waypoints: [p1, { x: cx1, y: p1.y }, { x: cx2, y: p2.y }, p2],
    };
  }

  const vx = wire.p2.x - wire.p1.x;
  const vy = wire.p2.y - wire.p1.y;
  const vLenSq = vx * vx + vy * vy || 1;

  // Sort ties cleanly along source -> destination progression
  const ordered = [...tiesForWire].sort((a, b) => {
    const ta = ((a.tie.x - wire.p1.x) * vx + (a.tie.y - wire.p1.y) * vy) / vLenSq;
    const tb = ((b.tie.x - wire.p1.x) * vx + (b.tie.y - wire.p1.y) * vy) / vLenSq;
    return ta - tb;
  });

  // Always exit source rightward (+x) and enter target rightward (+x) matching node port orientation
  const knots: Array<{ pt: Point2D; dir: Point2D; isTie: boolean }> = [
    { pt: wire.p1, dir: { x: 1, y: 0 }, isTie: false },
    ...ordered.map((rt) => {
      const offset = rt.laneOffsets.get(wire.key) ?? 0;
      return {
        pt: {
          x: rt.tie.x + rt.normal.x * offset,
          y: rt.tie.y + rt.normal.y * offset,
        },
        dir: rt.tangent,
        isTie: true,
      };
    }),
    { pt: wire.p2, dir: { x: 1, y: 0 }, isTie: false },
  ];

  let d = `M ${knots[0].pt.x} ${knots[0].pt.y}`;
  const samplePts: Point2D[] = [knots[0].pt];

  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[i];
    const b = knots[i + 1];
    const dx = b.pt.x - a.pt.x;
    const dy = b.pt.y - a.pt.y;
    const dist = Math.hypot(dx, dy);

    // Project segment vector onto each tangent to keep curves tight and avoid overshooting on sharp fan-outs
    const baseHandle = Math.max(14, Math.min(95, dist * 0.36));
    const projA = Math.max(0, dx * a.dir.x + dy * a.dir.y);
    const projB = Math.max(0, dx * b.dir.x + dy * b.dir.y);

    const h1 = a.isTie
      ? Math.max(8, Math.min(baseHandle, projA > 6 ? projA * 0.55 : dist * 0.22))
      : Math.max(14, Math.min(baseHandle, Math.max(22, Math.abs(dx) * 0.55)));
    const h2 = b.isTie
      ? Math.max(8, Math.min(baseHandle, projB > 6 ? projB * 0.55 : dist * 0.22))
      : Math.max(14, Math.min(baseHandle, Math.max(22, Math.abs(dx) * 0.55)));

    const c1 = { x: a.pt.x + a.dir.x * h1, y: a.pt.y + a.dir.y * h1 };
    const c2 = { x: b.pt.x - b.dir.x * h2, y: b.pt.y - b.dir.y * h2 };
    d += ` C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.pt.x} ${b.pt.y}`;
    samplePts.push(c1, c2, b.pt);
  }

  const midKnot = ordered[Math.floor(ordered.length / 2)];
  const midOffset = midKnot.laneOffsets.get(wire.key) ?? 0;
  return {
    path: d,
    mid: {
      x: midKnot.tie.x + midKnot.normal.x * midOffset,
      y: midKnot.tie.y + midKnot.normal.y * midOffset,
    },
    waypoints: samplePts,
  };
}

/**
 * Sample points along a wire path for accurate lasso hit-testing.
 */
export function wireHitsRect(
  p1: Point2D,
  p2: Point2D,
  tiesForWire: ResolvedCableTie[],
  rect: { x1: number; y1: number; x2: number; y2: number },
): boolean {
  const inside = (x: number, y: number) =>
    x >= rect.x1 && x <= rect.x2 && y >= rect.y1 && y <= rect.y2;

  // Quick check: endpoints or any tie point
  if (inside(p1.x, p1.y) || inside(p2.x, p2.y)) return true;
  for (const rt of tiesForWire) {
    if (inside(rt.tie.x, rt.tie.y)) return true;
  }

  // Sample cubic segments cleanly
  const vx = p2.x - p1.x;
  const vy = p2.y - p1.y;
  const vLenSq = vx * vx + vy * vy || 1;
  const ordered = [...tiesForWire].sort((a, b) => {
    const ta = ((a.tie.x - p1.x) * vx + (a.tie.y - p1.y) * vy) / vLenSq;
    const tb = ((b.tie.x - p1.x) * vx + (b.tie.y - p1.y) * vy) / vLenSq;
    return ta - tb;
  });

  const knots: Array<{ pt: Point2D; dir: Point2D }> = [
    { pt: p1, dir: { x: 1, y: 0 } },
    ...ordered.map((rt) => ({ pt: { x: rt.tie.x, y: rt.tie.y }, dir: rt.tangent })),
    { pt: p2, dir: { x: 1, y: 0 } },
  ];

  const steps = 16;
  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[i];
    const b = knots[i + 1];
    const dist = Math.hypot(b.pt.x - a.pt.x, b.pt.y - a.pt.y);
    const handle =
      tiesForWire.length === 0
        ? b.pt.x < a.pt.x
          ? Math.max(60, Math.min(140, Math.abs(b.pt.y - a.pt.y) * 0.4 + 40))
          : Math.max(46, Math.min(180, Math.abs(b.pt.x - a.pt.x) * 0.55))
        : Math.max(16, Math.min(130, dist * 0.42));

    const c1x = a.pt.x + a.dir.x * handle;
    const c1y = a.pt.y + a.dir.y * handle;
    const c2x = b.pt.x - b.dir.x * handle;
    const c2y = b.pt.y - b.dir.y * handle;

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const mt = 1 - t;
      const x =
        mt * mt * mt * a.pt.x +
        3 * mt * mt * t * c1x +
        3 * mt * t * t * c2x +
        t * t * t * b.pt.x;
      const y =
        mt * mt * mt * a.pt.y +
        3 * mt * mt * t * c1y +
        3 * mt * t * t * c2y +
        t * t * t * b.pt.y;
      if (inside(x, y)) return true;
    }
  }
  return false;
}

/**
 * Clean up ties that have fewer than 2 surviving wires (e.g. after deleting or untying).
 */
export function pruneCableTies(
  cableTies: CableTie[],
  validWireKeys: Set<string>,
): CableTie[] {
  return cableTies
    .map((tie) => ({
      ...tie,
      wires: Array.from(new Set(tie.wires.filter((k) => validWireKeys.has(k)))),
    }))
    .filter((tie) => tie.wires.length >= 2);
}
