import { describe, expect, it } from 'vitest';
import { layoutMap, sharedIds, type MapComponent, type MapRelationship } from './diagram-layout';

const comp = (id: string, kind = 'component'): MapComponent => ({ id, name: `Name ${id}`, kind });
let n = 0;
const rel = (from: string, to: string, basis = 'inferred'): MapRelationship => ({ id: `REL${++n}`, from, to, basis });
const node = (l: ReturnType<typeof layoutMap>, id: string) => l.nodes.find((x) => x.id === id)!;

describe('sharedIds', () => {
  const internal = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'].map((id) => comp(id));

  it('marks a component used by at least 3/4 of the other internal components', () => {
    const rels = ['C1', 'C2', 'C3', 'C4'].map((f) => rel(f, 'C6'));
    expect([...sharedIds(internal, rels)]).toEqual(['C6']);
  });

  it('does not mark a component used by fewer, or calls from external systems', () => {
    const rels = [...['C1', 'C2', 'C3'].map((f) => rel(f, 'C6')), rel('X1', 'C6')];
    expect(sharedIds([...internal, comp('X1', 'external_system')], rels).size).toBe(0);
  });

  it('never marks anything on a small map', () => {
    const small = internal.slice(0, 4);
    expect(sharedIds(small, ['C1', 'C2', 'C3'].map((f) => rel(f, 'C4'))).size).toBe(0);
  });
});

describe('layoutMap', () => {
  it('puts a component below every component that uses it', () => {
    const l = layoutMap(['C1', 'C2', 'C3'].map((id) => comp(id)), [rel('C1', 'C2'), rel('C2', 'C3'), rel('C1', 'C3')]);
    expect(node(l, 'C1').y).toBeLessThan(node(l, 'C2').y);
    expect(node(l, 'C2').y).toBeLessThan(node(l, 'C3').y);
  });

  it('survives a cycle and still places both ends', () => {
    const l = layoutMap(['C1', 'C2', 'C3'].map((id) => comp(id)), [rel('C3', 'C1'), rel('C1', 'C2'), rel('C2', 'C1')]);
    expect(l.nodes).toHaveLength(3);
    expect(node(l, 'C3').y).toBeLessThan(node(l, 'C1').y);
    expect(node(l, 'C1').y).not.toBe(node(l, 'C2').y);
    expect(l.edges).toHaveLength(3);
  });

  it('puts receiving external systems right of the core and starting ones left', () => {
    const l = layoutMap([comp('C1'), comp('C2'), comp('X1', 'external_system'), comp('X2', 'external_system')],
      [rel('C1', 'C2'), rel('C2', 'X1'), rel('X2', 'C1')]);
    const core = l.nodes.filter((x) => x.role === 'core');
    expect(node(l, 'X1').x).toBeGreaterThan(Math.max(...core.map((x) => x.x + x.w)));
    expect(node(l, 'X2').x + node(l, 'X2').w).toBeLessThan(Math.min(...core.map((x) => x.x)));
    expect(node(l, 'X1').role).toBe('external');
  });

  it('places shared components in a band below the core and flags their edges', () => {
    const comps = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'].map((id) => comp(id));
    const rels = [rel('C1', 'C2'), ...['C1', 'C2', 'C3', 'C4'].map((f) => rel(f, 'C6'))];
    const l = layoutMap(comps, rels);
    const s = node(l, 'C6');
    expect(s.role).toBe('shared');
    const coreBottom = Math.max(...l.nodes.filter((x) => x.role === 'core').map((x) => x.y + x.h));
    expect(s.y).toBeGreaterThan(coreBottom);
    expect(l.edges.filter((e) => e.shared).map((e) => e.to)).toEqual(['C6', 'C6', 'C6', 'C6']);
    expect(l.edges.find((e) => e.from === 'C1' && e.to === 'C2')!.shared).toBe(false);
  });

  it('drops self loops and relationships to unknown components', () => {
    const l = layoutMap([comp('C1'), comp('C2')], [rel('C1', 'C1'), rel('C1', 'C9'), rel('C1', 'C2')]);
    expect(l.edges.map((e) => [e.from, e.to])).toEqual([['C1', 'C2']]);
  });

  it('never overlaps two nodes and stays inside its own size', () => {
    const comps = [...['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8'].map((id) => comp(id)), comp('X1', 'external_system'), comp('X2', 'external_system')];
    const rels = [rel('C1', 'C2'), rel('C1', 'C3'), rel('C2', 'C4'), rel('C3', 'C4'), rel('C5', 'C4'), rel('C2', 'X1'), rel('C4', 'X2'),
      ...['C1', 'C2', 'C3', 'C4', 'C5', 'C6'].map((f) => rel(f, 'C8')), rel('C7', 'C1')];
    const l = layoutMap(comps, rels);
    for (const a of l.nodes) {
      expect(a.x + a.w).toBeLessThanOrEqual(l.width);
      expect(a.y + a.h).toBeLessThanOrEqual(l.height);
      for (const b of l.nodes) {
        if (a === b) continue;
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        expect(apart, `${a.id} overlaps ${b.id}`).toBe(true);
      }
    }
  });

  it('gives the same layout for the same model', () => {
    const comps = ['C1', 'C2', 'C3'].map((id) => comp(id));
    const rels = [rel('C1', 'C2'), rel('C2', 'C3'), rel('C3', 'C1')];
    expect(layoutMap(comps, rels)).toEqual(layoutMap(comps, rels));
  });
});

/** Points along an SVG path made of one M and cubic C segments, as layoutMap writes it. */
function sample(path: string): { x: number; y: number }[] {
  const nums = path.match(/-?\d+(\.\d+)?/g)!.map(Number);
  const out: { x: number; y: number }[] = [];
  let [x0, y0] = [nums[0]!, nums[1]!];
  for (let i = 2; i + 5 < nums.length; i += 6) {
    const [x1, y1, x2, y2, x3, y3] = nums.slice(i, i + 6) as [number, number, number, number, number, number];
    for (let k = 0; k <= 40; k++) {
      const t = k / 40;
      const u = 1 - t;
      out.push({ x: u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, y: u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3 });
    }
    [x0, y0] = [x3, y3];
  }
  return out;
}

function crossings(l: ReturnType<typeof layoutMap>): string[] {
  const hits: string[] = [];
  for (const e of l.edges) {
    const pts = sample(e.path);
    for (const n of l.nodes) {
      if (n.id === e.from || n.id === e.to) continue;
      if (pts.some((p) => p.x > n.x + 2 && p.x < n.x + n.w - 2 && p.y > n.y + 2 && p.y < n.y + n.h - 2)) hits.push(`${e.id} ${e.from}->${e.to} crosses ${n.id}`);
    }
  }
  return hits;
}

describe('layoutMap routing', () => {
  it('sends an edge that skips rows around the boxes in between', () => {
    const l = layoutMap(['C1', 'C2', 'C3', 'C4'].map((id) => comp(id)), [rel('C1', 'C2'), rel('C2', 'C3'), rel('C3', 'C4'), rel('C1', 'C4')]);
    expect(crossings(l)).toEqual([]);
  });

  it('runs an edge to an external system along the channel when another box is in the way', () => {
    const l = layoutMap([comp('C1'), comp('C2'), comp('C3'), comp('X1', 'external_system')], [rel('C1', 'C3'), rel('C2', 'C3'), rel('C1', 'X1')]);
    expect(crossings(l)).toEqual([]);
  });

  it('crosses no box on the mama-crm model (10 components, 30 relationships, run 2026-11-19)', () => {
    const comps = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8'].map((id) => comp(id)).concat([comp('C9', 'external_system'), comp('C10', 'external_system')]);
    const edges = 'C2>C9 C2>C10 C2>C3 C2>C4 C2>C1 C2>C8 C3>C1 C4>C8 C4>C1 C5>C10 C5>C9 C5>C1 C5>C3 C5>C4 C5>C2 C5>C8 C6>C5 C6>C2 C6>C3 C6>C9 C6>C10 C6>C8 C7>C1 C1>C8 C3>C8 C2>C5 C7>C2 C7>C5 C7>C4 C7>C3';
    const l = layoutMap(comps, edges.split(' ').map((e) => rel(e.split('>')[0]!, e.split('>')[1]!)));
    expect(crossings(l)).toEqual([]);
  });
});
