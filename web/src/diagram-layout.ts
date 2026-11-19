// Pure layout for the interactive component map (web/src/ComponentMap.tsx). No DOM, no
// dependency: the same model always gives the same positions.
//
// Three regions:
// - core components in rows by dependency depth: a component sits below every component that
//   uses it (longest path over the dependency graph, cycles broken by DFS back edges);
// - external systems in a column outside the core: right when they mostly receive edges, left
//   when they mostly start them;
// - "shared" components in a band under the core: used by at least 3 and at least 3/4 of the
//   other internal components (e.g. an authorization or data isolation component). Their edges
//   are drawn only when one end is in focus, so they do not cross the whole map.
//
// Edges never cut through a box that is not one of their ends: an edge that skips rows gets a
// dummy in each row it crosses (Sugiyama-style) and passes through the gap that dummy keeps open;
// an edge to an external system runs along the channel between rows when boxes are in its way.

export interface MapComponent { id: string; name: string; kind: string }
export interface MapRelationship { id: string; from: string; to: string; basis: string }

export type NodeRole = 'core' | 'external' | 'shared';
type Side = 'left' | 'right' | 'top' | 'bottom';

export interface MapNode { id: string; name: string; role: NodeRole; x: number; y: number; w: number; h: number }
export interface MapEdge {
  id: string;
  from: string;
  to: string;
  basis: string;
  /** SVG path data (one cubic Bézier). */
  path: string;
  /** Point halfway along the curve, for markers and tooltips. */
  mid: { x: number; y: number };
  /** One end is a shared component: hidden until that end or the other is in focus. */
  shared: boolean;
}
export interface MapLayout { width: number; height: number; nodes: MapNode[]; edges: MapEdge[] }

export const NODE_W = 196;
export const NODE_H = 66;
const COL_GAP = 56;
const ROW_GAP = 70;
const EXT_GAP = 120;
const EXT_ROW_GAP = 40;
const SHARED_GAP = 84;
const PAD = 28;
/** Width of a long edge's pass through a row, and its gap to the boxes beside it. */
const DUMMY_W = 16;
const DUMMY_GAP = 18;

/** Internal components count as shared only on maps at least this big. */
const SHARED_MIN_INTERNAL = 5;
const SHARED_MIN_CALLERS = 3;
const SHARED_MIN_SHARE = 0.75;

export function sharedIds(components: MapComponent[], relationships: MapRelationship[]): Set<string> {
  const internal = components.filter((c) => c.kind !== 'external_system');
  const out = new Set<string>();
  if (internal.length < SHARED_MIN_INTERNAL) return out;
  const internalIds = new Set(internal.map((c) => c.id));
  for (const c of internal) {
    const callers = new Set(relationships.filter((r) => r.to === c.id && r.from !== c.id && internalIds.has(r.from)).map((r) => r.from));
    if (callers.size >= SHARED_MIN_CALLERS && callers.size / (internal.length - 1) >= SHARED_MIN_SHARE) out.add(c.id);
  }
  return out;
}

/** Row of each core component: longest path from a component nobody uses. */
function layers(ids: string[], edges: MapRelationship[]): Map<string, number> {
  const out = new Map<string, string[]>(ids.map((id) => [id, []]));
  const indeg = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const e of edges) {
    out.get(e.from)!.push(e.to);
    indeg.set(e.to, indeg.get(e.to)! + 1);
  }
  // DFS from the sources first, in model order; an edge back onto the stack closes a cycle and is ignored.
  const forward = new Map<string, string[]>(ids.map((id) => [id, []]));
  const state = new Map<string, 'open' | 'done'>();
  const order: string[] = [];
  const visit = (id: string) => {
    state.set(id, 'open');
    for (const to of out.get(id)!) {
      if (state.get(to) === 'open') continue;
      forward.get(id)!.push(to);
      if (!state.has(to)) visit(to);
    }
    state.set(id, 'done');
    order.push(id);
  };
  for (const id of [...ids.filter((id) => indeg.get(id) === 0), ...ids]) if (!state.has(id)) visit(id);

  const layer = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const id of order.reverse()) for (const to of forward.get(id)!) layer.set(to, Math.max(layer.get(to)!, layer.get(id)! + 1));
  return layer;
}

interface Link { from: string; to: string }

/**
 * Barycentre ordering: sweeps down (by neighbours in the row above) and up (by neighbours in the
 * row below), keeping model order on ties.
 */
function orderRows(rows: string[][], links: Link[]): void {
  const sweep = (r: number, ref: string[]) => {
    const at = new Map(ref.map((id, i) => [id, i]));
    const score = (id: string) => {
      const ps = links.flatMap((e) => (e.to === id && at.has(e.from) ? [at.get(e.from)!] : e.from === id && at.has(e.to) ? [at.get(e.to)!] : []));
      return ps.length === 0 ? null : ps.reduce((a, b) => a + b, 0) / ps.length;
    };
    // Items with no neighbour in `ref` keep their place; the others are sorted around them.
    const row = rows[r]!;
    const scored = row.map((id, i) => ({ id, i, s: score(id) ?? i * (ref.length / Math.max(1, row.length)) }));
    scored.sort((a, b) => (a.s === b.s ? a.i - b.i : a.s - b.s));
    rows[r] = scored.map((x) => x.id);
  };
  for (let pass = 0; pass < 3; pass++) {
    for (let r = 1; r < rows.length; r++) sweep(r, rows[r - 1]!);
    for (let r = rows.length - 2; r >= 0; r--) sweep(r, rows[r + 1]!);
  }
  for (let r = 1; r < rows.length; r++) sweep(r, rows[r - 1]!);
}

/** Centred positions of n boxes along one axis, `size` long each, `gap` apart, in a span of `slots` boxes. */
function spread(n: number, start: number, slots: number, size: number, gap: number): number[] {
  const offset = ((slots - n) * (size + gap)) / 2;
  return Array.from({ length: n }, (_, i) => start + offset + i * (size + gap));
}

/** A point a long edge passes through: the gap it uses in an intermediate row ('v'), or a channel between rows ('h'). */
interface Waypoint { x: number; y: number; axis: 'v' | 'h' }

interface Geometry {
  nodes: Map<string, MapNode>;
  /** Dummy id → centre x and row of a long edge's pass through an intermediate row. */
  dummies: Map<string, { x: number; top: number; bottom: number }>;
  /** Relationship id → its dummy ids, in order from `from` to `to`. */
  chains: Map<string, string[]>;
  coreLeft: number;
  coreRight: number;
  shared: Set<string>;
}

export function layoutMap(components: MapComponent[], relationships: MapRelationship[]): MapLayout {
  const byId = new Map(components.map((c) => [c.id, c]));
  const rels = relationships.filter((r) => r.from !== r.to && byId.has(r.from) && byId.has(r.to));
  const shared = sharedIds(components, rels);
  const isExternal = (id: string) => byId.get(id)!.kind === 'external_system';
  const coreIds = components.filter((c) => !isExternal(c.id) && !shared.has(c.id)).map((c) => c.id);
  const coreSet = new Set(coreIds);
  const coreEdges = rels.filter((r) => coreSet.has(r.from) && coreSet.has(r.to));
  const sharedList = components.filter((c) => shared.has(c.id)).map((c) => c.id);

  // Core rows, top to bottom by dependency depth; the shared band counts as one more row.
  const layer = layers(coreIds, coreEdges);
  const rows: string[][] = [];
  for (const id of coreIds) (rows[layer.get(id)!] ??= []).push(id);
  for (let i = 0; i < rows.length; i++) rows[i] ??= [];
  const level = (id: string) => (shared.has(id) ? rows.length : layer.get(id));

  // A relationship that skips rows gets one dummy per row it crosses, so it can pass between the
  // boxes of that row instead of through them.
  const chains = new Map<string, string[]>();
  const links: Link[] = [];
  for (const r of rels) {
    const lf = level(r.from);
    const lt = level(r.to);
    if (lf === undefined || lt === undefined || (shared.has(r.from) && shared.has(r.to))) continue;
    const step = lt > lf ? 1 : -1;
    const chain: string[] = [];
    for (let l = lf + step; l !== lt; l += step) {
      if (l >= rows.length) break;
      const id = `${r.id}#${l}`;
      rows[l]!.push(id);
      chain.push(id);
    }
    if (chain.length > 0) chains.set(r.id, chain);
    const path = [r.from, ...chain, r.to];
    for (let i = 0; i + 1 < path.length; i++) links.push({ from: path[i]!, to: path[i + 1]! });
  }
  orderRows(rows, links);

  // External systems: left when they start more edges than they receive.
  const externals = components.filter((c) => isExternal(c.id)).map((c) => c.id);
  const starts = (id: string) => rels.filter((r) => r.from === id).length;
  const ends = (id: string) => rels.filter((r) => r.to === id).length;
  const leftExt = externals.filter((id) => starts(id) > ends(id));
  const rightExt = externals.filter((id) => starts(id) <= ends(id));

  const nodes = new Map<string, MapNode>();
  const dummies = new Map<string, { x: number; top: number; bottom: number }>();
  const place = (id: string, role: NodeRole, x: number, y: number) => nodes.set(id, { id, name: byId.get(id)!.name, role, x, y, w: NODE_W, h: NODE_H });

  const isDummy = (id: string) => id.includes('#');
  const widthOf = (id: string) => (isDummy(id) ? DUMMY_W : NODE_W);
  const gapAfter = (a: string, b: string) => (isDummy(a) || isDummy(b) ? DUMMY_GAP : COL_GAP);
  const rowWidth = (row: string[]) => row.reduce((w, id, i) => w + widthOf(id) + (i > 0 ? gapAfter(row[i - 1]!, id) : 0), 0);
  const sharedWidth = sharedList.length * (NODE_W + COL_GAP) - COL_GAP;
  const coreLeft = PAD + (leftExt.length > 0 ? NODE_W + EXT_GAP : 0);
  const coreWidth = Math.max(NODE_W, sharedWidth, ...rows.map(rowWidth));
  rows.forEach((row, r) => {
    const top = PAD + r * (NODE_H + ROW_GAP);
    let x = coreLeft + (coreWidth - rowWidth(row)) / 2;
    row.forEach((id, i) => {
      if (i > 0) x += gapAfter(row[i - 1]!, id);
      if (isDummy(id)) dummies.set(id, { x: x + DUMMY_W / 2, top, bottom: top + NODE_H });
      else place(id, 'core', x, top);
      x += widthOf(id);
    });
  });
  const coreBottom = PAD + Math.max(1, rows.length) * (NODE_H + ROW_GAP) - ROW_GAP;

  // Shared band, centred under the core.
  const sharedY = (rows.length > 0 ? coreBottom : PAD - SHARED_GAP) + SHARED_GAP;
  const sharedXs = spread(sharedList.length, coreLeft + (coreWidth - sharedWidth) / 2, sharedList.length, NODE_W, COL_GAP);
  sharedList.forEach((id, i) => place(id, 'shared', sharedXs[i]!, sharedY));

  // Externals beside the core, ordered by the mean y of the components they touch, so their edges cross less.
  const meanY = (id: string) => {
    const ys = rels.flatMap((r) => (r.from === id ? [r.to] : r.to === id ? [r.from] : [])).map((o) => nodes.get(o)?.y).filter((y): y is number => y !== undefined);
    return ys.length === 0 ? Number.POSITIVE_INFINITY : ys.reduce((a, b) => a + b, 0) / ys.length;
  };
  const bottom = Math.max(PAD + NODE_H, ...[...nodes.values()].map((n) => n.y + n.h));
  const placeColumn = (ids: string[], colX: number) => {
    const sorted = ids.map((id, i) => ({ id, i, s: meanY(id) })).sort((a, b) => (a.s === b.s ? a.i - b.i : a.s - b.s));
    const slots = Math.max(sorted.length, Math.floor((bottom - PAD + EXT_ROW_GAP) / (NODE_H + EXT_ROW_GAP)));
    const ys = spread(sorted.length, PAD, slots, NODE_H, EXT_ROW_GAP);
    sorted.forEach((s, i) => place(s.id, 'external', colX, ys[i]!));
  };
  placeColumn(leftExt, PAD);
  placeColumn(rightExt, coreLeft + coreWidth + EXT_GAP);

  const all = [...nodes.values()];
  const width = Math.max(...all.map((n) => n.x + n.w)) + PAD;
  const height = Math.max(...all.map((n) => n.y + n.h)) + PAD;
  const geo: Geometry = { nodes, dummies, chains, coreLeft, coreRight: coreLeft + coreWidth, shared };
  return { width, height, nodes: all, edges: route(rels, geo) };
}

function sides(a: MapNode, b: MapNode): [Side, Side] {
  if (a.role === 'external' || b.role === 'external') {
    if (a.x + a.w <= b.x) return ['right', 'left'];
    if (b.x + b.w <= a.x) return ['left', 'right'];
  }
  if (a.y + a.h <= b.y) return ['bottom', 'top'];
  if (b.y + b.h <= a.y) return ['top', 'bottom'];
  if (a.x + a.w <= b.x) return ['right', 'left'];
  if (b.x + b.w <= a.x) return ['left', 'right'];
  return ['bottom', 'bottom'];
}

const NORMAL: Record<Side, [number, number]> = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };

/**
 * Sides and waypoints of one relationship:
 * - a long edge between rows passes its dummies, top to bottom of each crossed row;
 * - an edge to an external system that would cross other boxes leaves downward into the channel
 *   under its row, runs along it past the core, then turns to the external system.
 */
function plan(r: MapRelationship, geo: Geometry): { sa: Side; sb: Side; wps: Waypoint[] } {
  const a = geo.nodes.get(r.from)!;
  const b = geo.nodes.get(r.to)!;
  const chain = geo.chains.get(r.id);
  if (chain) {
    const [sa, sb] = sides(a, b);
    const down = sa === 'bottom';
    const wps = chain.flatMap((id) => {
      const d = geo.dummies.get(id)!;
      return down ? [{ x: d.x, y: d.top, axis: 'v' as const }, { x: d.x, y: d.bottom, axis: 'v' as const }]
        : [{ x: d.x, y: d.bottom, axis: 'v' as const }, { x: d.x, y: d.top, axis: 'v' as const }];
    });
    return { sa, sb, wps };
  }
  const ext = a.role === 'external' ? a : b.role === 'external' ? b : null;
  const inner = ext === a ? b : a;
  if (ext && inner.role !== 'external') {
    const toRight = ext.x > inner.x;
    const blocked = [...geo.nodes.values()].some((n) => n !== inner && n.role !== 'external' && (toRight ? n.x > inner.x : n.x < inner.x) && n.y + n.h > inner.y - ROW_GAP);
    if (blocked) {
      const channel = inner.y + inner.h + (inner.role === 'shared' ? 22 : ROW_GAP / 2);
      const exitX = toRight ? geo.coreRight + EXT_GAP / 3 : geo.coreLeft - EXT_GAP / 3;
      const extSide: Side = toRight ? 'left' : 'right';
      const there: Waypoint[] = [{ x: toRight ? inner.x + inner.w + 14 : inner.x - 14, y: channel, axis: 'h' }, { x: exitX, y: channel, axis: 'h' }];
      return ext === b ? { sa: 'bottom', sb: extSide, wps: there } : { sa: extSide, sb: 'bottom', wps: there.reverse() };
    }
  }
  const [sa, sb] = sides(a, b);
  return { sa, sb, wps: [] };
}

function route(rels: MapRelationship[], geo: Geometry): MapEdge[] {
  const ends = rels.map((r) => {
    const a = geo.nodes.get(r.from)!;
    const b = geo.nodes.get(r.to)!;
    const { sa, sb, wps } = plan(r, geo);
    const centre = (n: MapNode) => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });
    // Where each end heads first: its nearest waypoint, else the other node.
    const towardA = wps[0] ?? centre(b);
    const towardB = wps[wps.length - 1] ?? centre(a);
    return { r, a, b, sa, sb, wps, towardA, towardB, pa: { x: 0, y: 0 }, pb: { x: 0, y: 0 } };
  });

  // Spread the edges that share one side of a node along that side, ordered by where they head.
  const slots = new Map<string, { toward: { x: number; y: number }; set: (p: { x: number; y: number }) => void }[]>();
  const slot = (node: MapNode, side: Side, toward: { x: number; y: number }, set: (p: { x: number; y: number }) => void) => {
    const key = `${node.id}:${side}`;
    if (!slots.has(key)) slots.set(key, []);
    slots.get(key)!.push({ toward, set });
  };
  for (const e of ends) {
    slot(e.a, e.sa, e.towardA, (p) => (e.pa = p));
    slot(e.b, e.sb, e.towardB, (p) => (e.pb = p));
  }
  for (const [key, list] of slots) {
    const node = geo.nodes.get(key.slice(0, key.lastIndexOf(':')))!;
    const side = key.slice(key.lastIndexOf(':') + 1) as Side;
    const vertical = side === 'left' || side === 'right';
    list.sort((p, q) => (vertical ? p.toward.y - q.toward.y : p.toward.x - q.toward.x));
    list.forEach((s, i) => {
      const t = (i + 1) / (list.length + 1);
      const span = vertical ? node.h * 0.7 : node.w * 0.7;
      const along = (vertical ? node.h * 0.15 : node.w * 0.15) + t * span;
      s.set({
        x: side === 'left' ? node.x : side === 'right' ? node.x + node.w : node.x + along,
        y: side === 'top' ? node.y : side === 'bottom' ? node.y + node.h : node.y + along,
      });
    });
  }

  const f = (n: number) => Math.round(n * 10) / 10;
  return ends.map(({ r, sa, sb, wps, pa, pb }) => {
    // Smooth curve through the points (cubic Hermite): the ends leave and enter along the side's
    // normal, a waypoint keeps its axis so the curve stays inside its gap or channel.
    const pts = [pa, ...wps, pb];
    const n = pts.length - 1;
    // An end's handle is half the distance along its side's axis, so the curve leaves and enters
    // straight and does not bulge into the row behind it.
    const reach = (i: number, side: Side) => {
      const along = side === 'left' || side === 'right' ? pts[i + 1]!.x - pts[i]!.x : pts[i + 1]!.y - pts[i]!.y;
      return Math.max(40, Math.abs(along) / 2) * 3;
    };
    const tangent = (i: number): [number, number] => {
      if (i === 0) return [NORMAL[sa][0] * reach(0, sa), NORMAL[sa][1] * reach(0, sa)];
      if (i === n) return [-NORMAL[sb][0] * reach(n - 1, sb), -NORMAL[sb][1] * reach(n - 1, sb)];
      const w = wps[i - 1]!;
      const dx = (pts[i + 1]!.x - pts[i - 1]!.x) / 2;
      const dy = (pts[i + 1]!.y - pts[i - 1]!.y) / 2;
      return w.axis === 'v' ? [0, dy] : [dx, 0];
    };
    let path = `M${f(pa.x)},${f(pa.y)}`;
    const segs: { p0: { x: number; y: number }; c1: { x: number; y: number }; c2: { x: number; y: number }; p1: { x: number; y: number } }[] = [];
    for (let i = 0; i < n; i++) {
      const p0 = pts[i]!;
      const p1 = pts[i + 1]!;
      const [t0x, t0y] = tangent(i);
      const [t1x, t1y] = tangent(i + 1);
      const c1 = { x: p0.x + t0x / 3, y: p0.y + t0y / 3 };
      const c2 = { x: p1.x - t1x / 3, y: p1.y - t1y / 3 };
      segs.push({ p0, c1, c2, p1 });
      path += ` C${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(p1.x)},${f(p1.y)}`;
    }
    const m = segs[Math.floor(segs.length / 2)]!;
    const mid = { x: (m.p0.x + 3 * m.c1.x + 3 * m.c2.x + m.p1.x) / 8, y: (m.p0.y + 3 * m.c1.y + 3 * m.c2.y + m.p1.y) / 8 };
    return {
      id: r.id,
      from: r.from,
      to: r.to,
      basis: r.basis,
      path,
      mid: { x: f(mid.x), y: f(mid.y) },
      shared: geo.shared.has(r.from) || geo.shared.has(r.to),
    };
  });
}
