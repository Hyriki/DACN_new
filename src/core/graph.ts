// Pure graph analysis on dependency edges. No LLM, no judgement: callers decide what a result means.

/**
 * Groups of two or more nodes that all reach each other (Tarjan's strongly
 * connected components). Members and groups follow the order of `nodes`; edges
 * with an end outside `nodes` are ignored.
 */
export function cycles(nodes: readonly string[], edges: readonly { from: string; to: string }[]): string[][] {
  const next = new Map<string, string[]>(nodes.map((n) => [n, []]));
  for (const e of edges) if (next.has(e.to)) next.get(e.from)?.push(e.to);

  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const groups: Set<string>[] = [];
  const visit = (node: string) => {
    index.set(node, index.size);
    low.set(node, index.get(node)!);
    stack.push(node);
    onStack.add(node);
    for (const to of next.get(node)!) {
      if (!index.has(to)) {
        visit(to);
        low.set(node, Math.min(low.get(node)!, low.get(to)!));
      } else if (onStack.has(to)) low.set(node, Math.min(low.get(node)!, index.get(to)!));
    }
    if (low.get(node) !== index.get(node)) return;
    const group = new Set<string>();
    let member: string;
    do {
      member = stack.pop()!;
      onStack.delete(member);
      group.add(member);
    } while (member !== node);
    if (group.size > 1) groups.push(group);
  };
  for (const node of nodes) if (!index.has(node)) visit(node);

  return groups
    .map((group) => nodes.filter((n) => group.has(n)))
    .sort((a, b) => nodes.indexOf(a[0]!) - nodes.indexOf(b[0]!));
}
