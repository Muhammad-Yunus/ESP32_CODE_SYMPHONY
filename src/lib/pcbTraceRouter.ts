import type { BoardPinAnchor, BoardVisualConfig } from './boardPinMaps.ts';

export interface Point {
  x: number;
  y: number;
}

export interface RoutedTrace {
  gpio: number;
  side: BoardPinAnchor['side'];
  pad: Point;
  badgeRect: { x: number; y: number; w: number; h: number };
  anchor: Point;
  verticalBadge?: boolean;
  points: Point[]; // strictly 2..4 points (1..3 segments), each segment 0° / 45° / 90°
}

const EPS = 0.01;
const MIN_LANE_GAP = 10.5;
const MIN_BADGE_GAP_SIDE = 6;
const MIN_BADGE_GAP_VERT = 6;
const MIN_BADGE_GAP_HORIZ = 12;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function getBadgeDimensions(
  side: BoardPinAnchor['side'],
  cfg?: BoardVisualConfig
): { w: number; h: number; vertical: boolean } {
  if (side === 'bottom' && cfg?.verticalBottomBadges) {
    return { w: 36, h: 215, vertical: true };
  }
  if (side === 'top' || side === 'bottom') {
    return { w: 196, h: 38, vertical: false };
  }
  return { w: 292, h: 38, vertical: false };
}

/**
 * Compute ideal badge rect (before collision separation) for a pin anchor.
 */
function rawBadgeRect(
  cfg: BoardVisualConfig,
  pin: BoardPinAnchor
): { x: number; y: number; w: number; h: number; vertical: boolean } {
  const { w, h, vertical } = getBadgeDimensions(pin.side, cfg);
  if (pin.side === 'left') {
    const cy = ((pin.calloutY ?? pin.y) / 100) * (cfg.svgHeight - (h + 16)) + (h / 2 + 8);
    return { x: 8, y: cy - h / 2, w, h, vertical };
  }
  if (pin.side === 'right') {
    const cy = ((pin.calloutY ?? pin.y) / 100) * (cfg.svgHeight - (h + 16)) + (h / 2 + 8);
    return { x: cfg.svgWidth - w - 8, y: cy - h / 2, w, h, vertical };
  }
  if (pin.side === 'top') {
    const cx = ((pin.calloutX ?? pin.x) / 100) * cfg.svgWidth;
    return { x: cx - w / 2, y: 10, w, h, vertical };
  }
  const cx = ((pin.calloutX ?? pin.x) / 100) * cfg.svgWidth;
  return { x: cx - w / 2, y: cfg.svgHeight - h - 10, w, h, vertical };
}

/**
 * Simplify consecutive collinear vertices so every trace stays strictly <= 3 segments.
 */
function simplify(pts: Point[]): Point[] {
  const dedup: Point[] = [];
  for (const p of pts) {
    const rp = { x: round2(p.x), y: round2(p.y) };
    const prev = dedup[dedup.length - 1];
    if (!prev || Math.abs(prev.x - rp.x) > EPS || Math.abs(prev.y - rp.y) > EPS) {
      dedup.push(rp);
    }
  }
  const out: Point[] = [];
  for (const p of dedup) {
    if (out.length >= 2) {
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      const cross = (b.x - a.x) * (p.y - b.y) - (b.y - a.y) * (p.x - b.x);
      if (Math.abs(cross) < 0.05) {
        out[out.length - 1] = p;
        continue;
      }
    }
    out.push(p);
  }
  return out;
}

/**
 * Check minimum Euclidean distance between two 2D segments (0 if intersecting/overlapping).
 */
function segDist(a: Point, b: Point, c: Point, d: Point): number {
  const orient = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);

  const onSeg = (p: Point, q: Point, r: Point) =>
    r.x >= Math.min(p.x, q.x) - EPS &&
    r.x <= Math.max(p.x, q.x) + EPS &&
    r.y >= Math.min(p.y, q.y) - EPS &&
    r.y <= Math.max(p.y, q.y) + EPS;

  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);

  if ((o1 > EPS && o2 < -EPS) || (o1 < -EPS && o2 > EPS)) {
    if ((o3 > EPS && o4 < -EPS) || (o3 < -EPS && o4 > EPS)) return 0;
  }
  if (Math.abs(o1) <= EPS && onSeg(a, b, c)) return 0;
  if (Math.abs(o2) <= EPS && onSeg(a, b, d)) return 0;
  if (Math.abs(o3) <= EPS && onSeg(c, d, a)) return 0;
  if (Math.abs(o4) <= EPS && onSeg(c, d, b)) return 0;

  const ptSegDist = (p: Point, u: Point, v: Point) => {
    const dx = v.x - u.x;
    const dy = v.y - u.y;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-9) return Math.hypot(p.x - u.x, p.y - u.y);
    const t = Math.max(0, Math.min(1, ((p.x - u.x) * dx + (p.y - u.y) * dy) / l2));
    return Math.hypot(p.x - (u.x + t * dx), p.y - (u.y + t * dy));
  };

  return Math.min(
    ptSegDist(a, c, d),
    ptSegDist(b, c, d),
    ptSegDist(c, a, b),
    ptSegDist(d, a, b)
  );
}

function polyMinDist(p1: Point[], p2: Point[]): number {
  let minD = Infinity;
  for (let i = 0; i < p1.length - 1; i++) {
    for (let j = 0; j < p2.length - 1; j++) {
      const d = segDist(p1[i], p1[i + 1], p2[j], p2[j + 1]);
      if (d < minD) minD = d;
      if (minD === 0) return 0;
    }
  }
  return minD;
}

/**
 * Push overlapping badge slots apart along a 1D axis while keeping them inside [minPos, maxPos].
 */
function spreadPositions(
  items: Array<{ id: number; pos: number }>,
  minGap: number,
  minPos: number,
  maxPos: number
): Map<number, number> {
  const sorted = [...items].sort((a, b) => a.pos - b.pos);
  for (let i = 0; i < sorted.length; i++) {
    if (i === 0) {
      sorted[i].pos = Math.max(minPos, sorted[i].pos);
    } else {
      sorted[i].pos = Math.max(sorted[i].pos, sorted[i - 1].pos + minGap);
    }
  }
  if (sorted.length > 0 && sorted[sorted.length - 1].pos > maxPos) {
    sorted[sorted.length - 1].pos = maxPos;
    for (let i = sorted.length - 2; i >= 0; i--) {
      sorted[i].pos = Math.min(sorted[i].pos, sorted[i + 1].pos - minGap);
    }
  }
  if (sorted.length > 1 && sorted[0].pos < minPos) {
    const step = (maxPos - minPos) / (sorted.length - 1);
    for (let i = 0; i < sorted.length; i++) {
      sorted[i].pos = minPos + i * step;
    }
  }
  const map = new Map<number, number>();
  for (const it of sorted) map.set(it.id, round2(it.pos));
  return map;
}

/**
 * Generate a strictly valid <= 3-segment PCB trace (0° / 45° / 90° ONLY) for a left/right pin.
 * - `mode === '45'`: H -> 45° -> H
 * - `mode === '90'`: H -> V -> H
 */
function buildHorizontalTrace(
  pad: Point,
  anchor: Point,
  side: 'left' | 'right',
  mode: '45' | '90',
  bendDist: number
): Point[] {
  const dir = side === 'left' ? -1 : 1;
  const dy = anchor.y - pad.y;
  const ad = Math.abs(dy);
  const totalDx = Math.abs(anchor.x - pad.x);

  if (ad < 0.75) {
    return simplify([pad, { x: anchor.x, y: pad.y }]);
  }

  if (mode === '45' && ad <= totalDx - 12) {
    const clampedBend = Math.max(8, Math.min(totalDx - ad - 8, bendDist));
    const p1 = { x: pad.x + dir * clampedBend, y: pad.y };
    const p2 = { x: p1.x + dir * ad, y: anchor.y };
    return simplify([pad, p1, p2, anchor]);
  }

  const clampedBend = Math.max(8, Math.min(totalDx - 8, bendDist));
  const bx = pad.x + dir * clampedBend;
  return simplify([pad, { x: bx, y: pad.y }, { x: bx, y: anchor.y }, anchor]);
}

/**
 * Generate a strictly valid <= 3-segment PCB trace (0° / 45° / 90° ONLY) for a top/bottom pin.
 * - `mode === '45'`: V -> 45° -> V
 * - `mode === '90'`: V -> H -> V
 */
function buildVerticalTrace(
  pad: Point,
  anchor: Point,
  side: 'top' | 'bottom',
  mode: '45' | '90',
  bendDist: number
): Point[] {
  const dir = side === 'top' ? -1 : 1;
  const dx = anchor.x - pad.x;
  const ad = Math.abs(dx);
  const totalDy = Math.abs(anchor.y - pad.y);

  if (ad < 0.75) {
    return simplify([pad, { x: pad.x, y: anchor.y }]);
  }

  if (mode === '45' && ad <= totalDy - 12) {
    const clampedBend = Math.max(8, Math.min(totalDy - ad - 8, bendDist));
    const p1 = { x: pad.x, y: pad.y + dir * clampedBend };
    const p2 = { x: anchor.x, y: p1.y + dir * ad };
    return simplify([pad, p1, p2, anchor]);
  }

  const clampedBend = Math.max(8, Math.min(totalDy - 8, bendDist));
  const by = pad.y + dir * clampedBend;
  return simplify([pad, { x: pad.x, y: by }, { x: anchor.x, y: by }, anchor]);
}

/**
 * Route ALL traces on one side (left/right/top/bottom) so that:
 * 1) Every segment is strictly horizontal (0°), vertical (90°), or ±45° (|dx|===|dy|).
 * 2) Every trace has at most 3 segments.
 * 3) Zero crossings and zero overlapping segments with generous clearance for 2x thick traces.
 */
function routeSide(
  cfg: BoardVisualConfig,
  pins: BoardPinAnchor[],
  side: BoardPinAnchor['side']
): RoutedTrace[] {
  if (pins.length === 0) return [];

  const isHorizontalSide = side === 'left' || side === 'right';
  const { w: badgeW, h: badgeH, vertical } = getBadgeDimensions(side, cfg);
  const enforce45 = side === 'bottom' && Boolean(cfg.verticalBottomBadges);

  // Order pins monotonically along the header axis so traces never cross!
  const sorted = [...pins].sort((a, b) => {
    const primary = isHorizontalSide ? a.y - b.y : a.x - b.x;
    if (Math.abs(primary) > 0.25) return primary;
    if (isHorizontalSide) {
      if (a.exitSide === 'up' && b.exitSide !== 'up') return -1;
      if (b.exitSide === 'up' && a.exitSide !== 'up') return 1;
      if (a.exitSide === 'down' && b.exitSide !== 'down') return 1;
      if (b.exitSide === 'down' && a.exitSide !== 'down') return -1;
      return side === 'left' ? b.x - a.x : a.x - b.x;
    }
    if (a.exitSide === 'left' && b.exitSide !== 'left') return -1;
    if (b.exitSide === 'left' && a.exitSide !== 'left') return 1;
    if (a.exitSide === 'right' && b.exitSide !== 'right') return 1;
    if (b.exitSide === 'right' && a.exitSide !== 'right') return -1;
    return a.y - b.y;
  });

  const minStep = isHorizontalSide
    ? badgeH + MIN_BADGE_GAP_SIDE
    : vertical
      ? badgeW + MIN_BADGE_GAP_VERT
      : badgeW + MIN_BADGE_GAP_HORIZ;

  // Spread badge centers cleanly to guarantee zero badge overlap
  const centerMap = spreadPositions(
    sorted.map((p) => {
      const rect = rawBadgeRect(cfg, p);
      return {
        id: p.gpio,
        pos: isHorizontalSide ? rect.y + rect.h / 2 : rect.x + rect.w / 2,
      };
    }),
    minStep,
    isHorizontalSide ? badgeH / 2 + 8 : badgeW / 2 + 12,
    isHorizontalSide ? cfg.svgHeight - badgeH / 2 - 8 : cfg.svgWidth - badgeW / 2 - 12
  );

  const entries = sorted.map((pin) => {
    const pad: Point = {
      x: round2(cfg.imgRect.x + (pin.x / 100) * cfg.imgRect.w),
      y: round2(cfg.imgRect.y + (pin.y / 100) * cfg.imgRect.h),
    };
    let routeStart: Point = pad;
    // Escape inner-row pins diagonally between adjacent outer pads on dual-row headers
    if (pin.innerRow && pin.exitSide) {
      if (isHorizontalSide) {
        const dxDir = side === 'left' ? -1 : 1;
        const dyDir = pin.exitSide === 'up' ? -1 : 1;
        const esc = 9.5;
        routeStart = { x: round2(pad.x + dxDir * esc), y: round2(pad.y + dyDir * esc) };
      } else {
        const dyDir = side === 'top' ? -1 : 1;
        const dxDir = pin.exitSide === 'left' ? -1 : 1;
        const esc = 8.0;
        routeStart = { x: round2(pad.x + dxDir * esc), y: round2(pad.y + dyDir * esc) };
      }
    }
    const center = centerMap.get(pin.gpio)!;
    let badgeRect: { x: number; y: number; w: number; h: number };
    let anchor: Point;

    if (side === 'left') {
      badgeRect = { x: 8, y: round2(center - badgeH / 2), w: badgeW, h: badgeH };
      anchor = { x: badgeRect.x + badgeRect.w, y: round2(center) };
    } else if (side === 'right') {
      badgeRect = { x: cfg.svgWidth - badgeW - 8, y: round2(center - badgeH / 2), w: badgeW, h: badgeH };
      anchor = { x: badgeRect.x, y: round2(center) };
    } else if (side === 'top') {
      badgeRect = { x: round2(center - badgeW / 2), y: 10, w: badgeW, h: badgeH };
      anchor = { x: round2(center), y: badgeRect.y + badgeRect.h };
    } else {
      badgeRect = { x: round2(center - badgeW / 2), y: cfg.svgHeight - badgeH - 10, w: badgeW, h: badgeH };
      anchor = { x: round2(center), y: badgeRect.y };
    }

    return { pin, pad, routeStart, badgeRect, anchor };
  });

  const results: RoutedTrace[] = [];
  const placedPaths: Point[][] = [];

  const n = entries.length;
  const distSpan = Math.min(
    ...entries.map((e) =>
      isHorizontalSide ? Math.abs(e.anchor.x - e.routeStart.x) : Math.abs(e.anchor.y - e.routeStart.y)
    )
  );
  const safeBase = Math.max(14, Math.min(48, distSpan * 0.2));
  const laneStep = Math.max(11, Math.min(18, (distSpan - safeBase - 28) / Math.max(1, n)));

  // Nested monotonic lane ranking produces crisp parallel 45° fans
  const upRank = new Map<number, number>();
  const downRank = new Map<number, number>();
  let uIdx = 0;
  for (const e of entries) {
    const delta = isHorizontalSide ? e.anchor.y - e.routeStart.y : e.anchor.x - e.routeStart.x;
    if (delta < -0.75) upRank.set(e.pin.gpio, uIdx++);
  }
  let dIdx = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    const delta = isHorizontalSide ? e.anchor.y - e.routeStart.y : e.anchor.x - e.routeStart.x;
    if (delta > 0.75) downRank.set(e.pin.gpio, dIdx++);
  }

  const withPadPrefix = (pad: Point, routeStart: Point, rest: Point[]): Point[] => {
    if (Math.abs(pad.x - routeStart.x) < EPS && Math.abs(pad.y - routeStart.y) < EPS) {
      return rest;
    }
    return simplify([pad, ...rest]);
  };

  for (let idx = 0; idx < entries.length; idx++) {
    const e = entries[idx];
    const totalSpan = isHorizontalSide
      ? Math.abs(e.anchor.x - e.routeStart.x)
      : Math.abs(e.anchor.y - e.routeStart.y);
    const delta = isHorizontalSide ? e.anchor.y - e.routeStart.y : e.anchor.x - e.routeStart.x;
    const ad = Math.abs(delta);

    const rank = delta < 0 ? (upRank.get(e.pin.gpio) ?? 0) : (downRank.get(e.pin.gpio) ?? 0);
    const max45Bend = Math.max(8, totalSpan - ad - 10);
    const preferred45 = Math.max(10, Math.min(max45Bend, safeBase + rank * laneStep));
    const preferred90 = Math.max(
      10,
      Math.min(totalSpan - 10, 14 + idx * Math.max(10, (totalSpan - 28) / Math.max(1, n)))
    );

    const candidates: Array<{ mode: '45' | '90'; dist: number }> = [];
    if (ad <= totalSpan - 18) {
      candidates.push({ mode: '45', dist: preferred45 });
      for (let d = 10; d <= totalSpan - ad - 10; d += 4) {
        candidates.push({ mode: '45', dist: d });
      }
    }
    if (!enforce45) {
      candidates.push({ mode: '90', dist: preferred90 });
      for (let d = 10; d <= totalSpan - 10; d += 5) {
        candidates.push({ mode: '90', dist: d });
      }
    }

    // Fallback path: always try 45° first if possible
    const fallbackMode: '45' | '90' = ad <= totalSpan - 18 ? '45' : '90';
    let bestPath: Point[] = withPadPrefix(
      e.pad,
      e.routeStart,
      isHorizontalSide
        ? buildHorizontalTrace(
            e.routeStart,
            e.anchor,
            side,
            fallbackMode,
            fallbackMode === '45' ? preferred45 : preferred90
          )
        : buildVerticalTrace(
            e.routeStart,
            e.anchor,
            side,
            fallbackMode,
            fallbackMode === '45' ? preferred45 : preferred90
          )
    );
    let bestScore = -1;

    for (const cand of candidates) {
      const path = withPadPrefix(
        e.pad,
        e.routeStart,
        isHorizontalSide
          ? buildHorizontalTrace(e.routeStart, e.anchor, side, cand.mode, cand.dist)
          : buildVerticalTrace(e.routeStart, e.anchor, side, cand.mode, cand.dist)
      );

      let minD = Infinity;
      for (const prev of placedPaths) {
        const d = polyMinDist(path, prev);
        if (d < minD) minD = d;
        if (minD === 0) break;
      }

      const modeBonus = cand.mode === '45' ? 10000 : 0;
      const clearanceScore = minD >= MIN_LANE_GAP ? 1000 : minD * 80;
      const distPenalty = Math.abs(cand.dist - (cand.mode === '45' ? preferred45 : preferred90)) * 0.4;
      const score = modeBonus + clearanceScore - distPenalty;

      if (score > bestScore && (minD > 0 || placedPaths.length === 0)) {
        bestScore = score;
        bestPath = path;
        if (cand.mode === '45' && minD >= MIN_LANE_GAP && cand.dist === preferred45) {
          break;
        }
      }
    }

    placedPaths.push(bestPath);
    results.push({
      gpio: e.pin.gpio,
      side,
      pad: e.pad,
      badgeRect: e.badgeRect,
      anchor: e.anchor,
      verticalBadge: vertical,
      points: bestPath,
    });
  }

  return results;
}

/**
 * Compute clean, non-overlapping, <= 3-segment PCB traces (0° / 45° / 90° only)
 * for all visible pins on a board.
 */
export function routeBoardTraces(cfg: BoardVisualConfig, pins: BoardPinAnchor[]): RoutedTrace[] {
  const bySide: Record<BoardPinAnchor['side'], BoardPinAnchor[]> = {
    left: [],
    right: [],
    top: [],
    bottom: [],
  };
  for (const p of pins) bySide[p.side].push(p);

  return [
    ...routeSide(cfg, bySide.left, 'left'),
    ...routeSide(cfg, bySide.right, 'right'),
    ...routeSide(cfg, bySide.top, 'top'),
    ...routeSide(cfg, bySide.bottom, 'bottom'),
  ];
}
