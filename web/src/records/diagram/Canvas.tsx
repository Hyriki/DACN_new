import { useEffect, useRef, useState } from 'react';
import type { Component, Relationship } from '../../api/types';
import { cx, Spinner, ZoomFrame } from '../../ui';
import { mountDiagram, type MountedDiagram } from './diagram-svg';
import { EdgePanel } from './EdgePanel';
import { EdgeLabel, HitArea } from './HitAreas';

// The drawing of the model: the run's SVG with a button over each component and over each
// dependency's label. A component an open question touches carries the number of such
// questions; clicking it focuses it. Clicking a dependency (its line or label) shows its record.

interface CanvasProps {
  /** URL of the run's diagram.svg. */
  src: string;
  components: Component[];
  /** The model's dependencies; without them the lines are not clickable. */
  relationships?: Relationship[];
  /** Open questions per component id. */
  counts: Map<string, number>;
  /** The focused component, outlined. */
  focus: string | null;
  onFocus: (id: string | null) => void;
}

const NO_RELATIONSHIPS: Relationship[] = [];

export function Canvas({ src, components, relationships = NO_RELATIONSHIPS, counts, focus, onFocus }: CanvasProps) {
  const host = useRef<HTMLDivElement>(null);
  const [diagram, setDiagram] = useState<MountedDiagram | null>(null);
  const [failed, setFailed] = useState(false);
  const [edge, setEdge] = useState<string | null>(null);
  const names = new Map(components.map((c) => [c.id, c.name]));

  // The run's records arrive anew on every poll; the SVG is fetched and measured again only when
  // the drawing or the records it is matched against change.
  const records = useRef({ components, relationships });
  records.current = { components, relationships };
  const recordsKey = `${components.map((c) => c.id).join(',')}|${relationships.map((r) => `${r.id}:${r.from}>${r.to}`).join(',')}`;

  useEffect(() => {
    let live = true;
    setFailed(false);
    fetch(src)
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error(String(res.status)))))
      .then((text) => live && host.current && setDiagram(mountDiagram(host.current, text, records.current.components, records.current.relationships)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [src, recordsKey]);

  useEffect(() => {
    const root = host.current;
    if (!root || !diagram) return;
    for (const g of root.querySelectorAll('g.link[data-selected]')) g.removeAttribute('data-selected');
    if (edge) root.querySelector(`g.link[data-rel="${CSS.escape(edge)}"]`)?.setAttribute('data-selected', '');
  }, [edge, diagram]);

  const pickComponent = (id: string) => onFocus(id === focus ? null : id);
  const pickEdge = (id: string) => setEdge(id === edge ? null : id);
  // A press that is not a drag: the component or dependency under it, or nothing.
  const click = (x: number, y: number) => {
    for (const n of document.elementsFromPoint(x, y)) {
      if (n instanceof HTMLElement && n.dataset.component !== undefined) return pickComponent(n.dataset.component);
      const rel = n.closest('[data-rel]')?.getAttribute('data-rel');
      if (rel) return pickEdge(rel);
    }
    onFocus(null);
    setEdge(null);
  };
  const shown = edge ? relationships.find((r) => r.id === edge) : undefined;

  return (
    <div className="flex min-h-[320px] flex-1 flex-col">
      {failed ? <img src={src} alt="Component diagram" className="max-h-full max-w-full" /> : (
        <ZoomFrame size={diagram?.size ?? null} resetKey={src} label="Component diagram" onClick={click} className="min-h-0 flex-1 border border-line bg-sheet/70"
          overlay={<>
            {!diagram && <span className="absolute inset-0 grid place-items-center text-ink-2"><span className="inline-flex items-center gap-2"><Spinner />Loading diagram…</span></span>}
            {shown && <EdgePanel relationship={shown} number={relationships.indexOf(shown) + 1} names={names} onClose={() => setEdge(null)} />}
          </>}>
          <div ref={host} className="size-full" />
          {diagram?.boxes.map((b) => <HitArea key={b.id} box={b} open={counts.get(b.id) ?? 0} focused={focus === b.id} onPick={pickComponent} />)}
          {diagram?.edges.map((e) => e.label && <EdgeLabel key={e.id} id={e.id} box={e.label} name={edgeName(relationships, names, e.id)} selected={edge === e.id} onPick={pickEdge} />)}
        </ZoomFrame>
      )}
      <Legend />
    </div>
  );
}

const edgeName = (relationships: Relationship[], names: Map<string, string>, id: string) => {
  const r = relationships.find((x) => x.id === id);
  return r ? `Dependency ${id}: ${names.get(r.from) ?? r.from} needs ${names.get(r.to) ?? r.to} for ${r.capability}` : `Dependency ${id}`;
};

const LINES = [
  { text: 'explicit', className: 'bg-ink' },
  { text: 'inferred', className: 'bg-inferred' },
  { text: 'unknown (?)', className: 'bg-wait' },
];
const Legend = () => (
  <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 pt-1 text-meta text-ink-2">
    <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-4 rounded-full bg-wait" />open questions touching the component</span>
    {LINES.map((l) => (
      <span key={l.text} className="inline-flex items-center gap-1.5"><span aria-hidden className={cx('h-0.5 w-[18px]', l.className)} />{l.text}</span>
    ))}
    <span className="hidden text-muted xl:inline">drag to pan · Ctrl/⌘ + scroll to zoom · click a component to filter questions, a line or its number to see the dependency</span>
  </div>
);
