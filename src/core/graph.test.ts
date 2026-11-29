import { describe, expect, it } from 'vitest';
import { cycles } from './graph.js';

const edge = (from: string, to: string) => ({ from, to });

describe('cycles', () => {
  it('finds nothing in an acyclic graph', () => {
    expect(cycles(['A', 'B', 'C'], [edge('A', 'B'), edge('A', 'C'), edge('B', 'C')])).toEqual([]);
  });

  it('returns each strongly connected group of two or more once, in node order', () => {
    const edges = [edge('B', 'A'), edge('A', 'C'), edge('C', 'B'), edge('D', 'E'), edge('E', 'D'), edge('C', 'D')];
    expect(cycles(['A', 'B', 'C', 'D', 'E', 'F'], edges)).toEqual([['A', 'B', 'C'], ['D', 'E']]);
  });

  it('ignores edges to nodes it was not given', () => {
    expect(cycles(['A', 'B'], [edge('A', 'X'), edge('X', 'A'), edge('A', 'B')])).toEqual([]);
  });
});
