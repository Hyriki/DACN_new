import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Basis, Component, Relationship } from './api';
import { layoutMap, type MapEdge, type MapNode } from './diagram-layout';
import { BasisPill, cx, DISPLAY, LABEL, Pill, Reqs } from './ui';

// Interactive view of the component model: names and basis-coloured arrows only, so the map stays
// readable at 10+ components and 30+ dependencies. Hover or select a component to bring it and its
// neighbours forward; everything else steps back. The details (purpose, capabilities, sources)
// live in the panel under the map. The PlantUML SVG of step 8 stays the exported UML artefact.

interface Props {
  components: Component[];
  relationships: Relationship[];
  /** Map only: no detail panel, no selection. */
  compact?: boolean;
  /** Fixed height for compact use; the map scales down to fit it. */
  maxHeight?: number;
}

const STROKE: Record<string, { color: string; dash?: string; width: number }> = {
  explicit: { color: 'var(--ink)', width: 1.8 },
  inferred: { color: 'var(--muted)', dash: '6 5', width: 1.5 },
  unknown: { color: 'var(--bad)', dash: '3 4', width: 1.8 },
};
const stroke = (basis: string) => STROKE[basis] ?? STROKE.unknown!;

export function ComponentMap({ components, relationships, compact = false, maxHeight }: Props) {
  const layout = useMemo(() => layoutMap(components, relationships), [components, relationships]);
  const comp = useMemo(() => new Map(components.map((c) => [c.id, c])), [components]);
  const rel = useMemo(() => new Map(relationships.map((r) => [r.id, r])), [relationships]);
  const [hover, setHover] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [edgeHover, setEdgeHover] = useState<string | null>(null);
  // Bases whose arrows are hidden (legend toggles). The layout does not change, so nothing jumps.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const toggle = (b: string) => setHidden((h) => {
    const next = new Set(h);
    if (!next.delete(b)) next.add(b);
    return next;
  });
  const focus = hover ?? selected;

  // Scale the map down (never up) to the width, and to maxHeight when given.
  const box = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBoxW(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = boxW === 0 ? 1 : Math.min(1, boxW / layout.width, maxHeight ? maxHeight / layout.height : 1);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSelected(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (selected && !comp.has(selected)) setSelected(null);
  }, [comp, selected]);

  const near = useMemo(() => {
    if (!focus) return null;
    const ids = new Set([focus]);
    for (const e of layout.edges) if (!hidden.has(e.basis) && (e.from === focus || e.to === focus)) ids.add(e.from === focus ? e.to : e.from);
    return ids;
  }, [focus, layout.edges, hidden]);

  const visible = (e: MapEdge) => !hidden.has(e.basis) && (!e.shared || e.from === focus || e.to === focus);
  const lit = (e: MapEdge) => focus !== null && (e.from === focus || e.to === focus);
  const hoveredEdge = edgeHover ? layout.edges.find((e) => e.id === edgeHover) : undefined;
  const pick = (id: string | null) => !compact && setSelected((s) => (s === id ? null : id));

  return (
    <div className="grid gap-4">
      <div ref={box} className="relative w-full overflow-hidden rounded-md bg-plate-2" style={{ height: layout.height * scale }}>
        <div className="absolute top-0 origin-top-left" style={{ left: Math.max(0, (boxW - layout.width * scale) / 2), width: layout.width, height: layout.height, transform: `scale(${scale})` }}
          onClick={(e) => e.target === e.currentTarget && setSelected(null)}>
          <SharedBand nodes={layout.nodes} />
          <svg width={layout.width} height={layout.height} className="pointer-events-none absolute inset-0" aria-hidden>
            <defs>
              {Object.entries(STROKE).map(([b, s]) => (
                <marker key={b} id={`arrow-${b}`} viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11" orient="auto-start-reverse">
                  <path d="M0,0 L10,5 L0,10 z" fill={s.color} />
                </marker>
              ))}
            </defs>
            {layout.edges.filter(visible).map((e) => {
              const s = stroke(e.basis);
              const on = lit(e) || e.id === edgeHover;
              return (
                <g key={e.id} style={{ opacity: focus === null ? (e.shared ? 0 : 0.85) : on ? 1 : 0.1 }} className="transition-opacity duration-200">
                  <path d={e.path} fill="none" stroke={s.color} strokeWidth={on ? s.width + 1.2 : s.width} strokeDasharray={s.dash} markerEnd={`url(#arrow-${e.basis in STROKE ? e.basis : 'unknown'})`} />
                  {e.basis === 'unknown' && (
                    <g transform={`translate(${e.mid.x},${e.mid.y})`}>
                      <circle r="9" fill="var(--bad)" />
                      <text textAnchor="middle" dy="4" fontSize="12" fontWeight="700" fill="#fff">?</text>
                    </g>
                  )}
                </g>
              );
            })}
            {/* Wide invisible strokes so a thin arrow is easy to hover. */}
            {layout.edges.filter(visible).map((e) => (
              <path key={`hit-${e.id}`} d={e.path} fill="none" stroke="transparent" strokeWidth={14} className="pointer-events-auto cursor-help"
                onMouseEnter={() => setEdgeHover(e.id)} onMouseLeave={() => setEdgeHover(null)} />
            ))}
          </svg>
          {layout.nodes.map((n) => (
            <Node key={n.id} n={n} c={comp.get(n.id)!} edges={layout.edges}
              dim={near !== null && !near.has(n.id)} active={n.id === focus} selected={n.id === selected}
              onEnter={() => setHover(n.id)} onLeave={() => setHover(null)} onClick={() => pick(n.id)} interactive={!compact} />
          ))}
          {hoveredEdge && rel.get(hoveredEdge.id) && (
            <EdgeTip edge={hoveredEdge} r={rel.get(hoveredEdge.id)!} from={comp.get(hoveredEdge.from)!.name} to={comp.get(hoveredEdge.to)!.name} width={layout.width} />
          )}
        </div>
      </div>

      <Legend relationships={relationships} hasShared={layout.nodes.some((n) => n.role === 'shared')} compact={compact} hidden={hidden} onToggle={compact ? undefined : toggle} />

      {!compact && (selected && comp.has(selected)
        ? <Detail c={comp.get(selected)!} relationships={relationships} comp={comp} onPick={(id) => setSelected(id)} />
        : <Attention relationships={relationships} components={components} comp={comp} onPick={(id) => setSelected(id)} />)}
    </div>
  );
}

// ------------------------------------------------------------------ map pieces

function Node({ n, c, edges, dim, active, selected, interactive, onEnter, onLeave, onClick }: {
  n: MapNode; c: Component; edges: MapEdge[]; dim: boolean; active: boolean; selected: boolean; interactive: boolean;
  onEnter: () => void; onLeave: () => void; onClick: () => void;
}) {
  const usedBy = edges.filter((e) => e.to === n.id).length;
  const unknown = c.responsibilities.filter((r) => r.basis === 'unknown').length + edges.filter((e) => (e.from === n.id || e.to === n.id) && e.basis === 'unknown').length;
  const external = n.role === 'external';
  return (
    <button type="button" onMouseEnter={onEnter} onMouseLeave={onLeave} onFocus={onEnter} onBlur={onLeave} onClick={onClick}
      aria-pressed={interactive ? selected : undefined} tabIndex={interactive ? 0 : -1}
      className={cx(
        'absolute grid content-center gap-1 rounded-md px-3 text-left transition-[opacity,box-shadow,transform] duration-200',
        external ? 'border-2 border-dashed border-ink-2 bg-plate' : n.role === 'shared' ? 'border-2 border-info bg-plate' : 'border-2 border-ink bg-plate',
        active && 'shadow-[0_8px_22px_rgba(22,32,26,0.25)]',
        selected && 'ring-4 ring-lamp-yellow',
        dim && 'opacity-30',
        interactive ? 'cursor-pointer' : 'cursor-default',
      )}
      style={{ left: n.x, top: n.y, width: n.w, height: n.h }}>
      <span className={cx(DISPLAY, 'line-clamp-2 text-[16.5px] leading-[1.05]', selected ? 'text-ink' : 'text-ink')}>{n.name}</span>
      <span className="flex items-center gap-1.5 whitespace-nowrap font-mono text-[11px] text-muted">
        <span className={cx('rounded-[3px] px-1 font-bold', external ? 'bg-neutral-soft text-ink-2' : n.role === 'shared' ? 'bg-info-soft text-info' : 'bg-ink text-lamp-yellow')}>{n.id}</span>
        {external ? 'external' : n.role === 'shared' ? `dùng bởi ${usedBy}` : `${c.responsibilities.length} responsibility`}
        {unknown > 0 && <span className="ml-auto flex-none rounded-full bg-bad px-1.5 font-bold text-white" title="Responsibility hoặc dependency chưa có source (unknown)">?{unknown}</span>}
      </span>
    </button>
  );
}

function SharedBand({ nodes }: { nodes: MapNode[] }) {
  const shared = nodes.filter((n) => n.role === 'shared');
  if (shared.length === 0) return null;
  const top = Math.min(...shared.map((n) => n.y)) - 30;
  const left = Math.min(...shared.map((n) => n.x)) - 18;
  const right = Math.max(...shared.map((n) => n.x + n.w)) + 18;
  const bottom = Math.max(...shared.map((n) => n.y + n.h)) + 14;
  return (
    <div className="pointer-events-none absolute rounded-lg border-2 border-dashed border-info/50 bg-info-soft/40" style={{ left, top, width: right - left, height: bottom - top }}>
      <span className="absolute left-3 top-1.5 whitespace-nowrap font-display text-[11.5px] font-bold uppercase tracking-[0.14em] text-info">Shared</span>
    </div>
  );
}

function EdgeTip({ edge, r, from, to, width }: { edge: MapEdge; r: Relationship; from: string; to: string; width: number }) {
  const w = 300;
  const left = Math.min(Math.max(8, edge.mid.x - w / 2), width - w - 8);
  return (
    <div role="tooltip" className="pointer-events-none absolute z-30 rounded-md border border-relay-line bg-relay px-3 py-2 text-[13px] leading-snug text-relay-ink shadow-[0_18px_40px_rgba(22,32,26,0.28)]"
      style={{ left, top: edge.mid.y + 14, width: w }}>
      <span className="font-mono text-[11px] text-lamp-yellow">{r.id} · {from} → {to}</span>
      <span className="mt-0.5 block">{r.capability}</span>
      <span className="mt-1 block font-display text-[11px] font-bold uppercase tracking-[0.1em] text-relay-ink-2">{r.basis}</span>
    </div>
  );
}

function Legend({ relationships, hasShared, compact, hidden, onToggle }: {
  relationships: Relationship[]; hasShared: boolean; compact: boolean; hidden: ReadonlySet<string>; onToggle?: (b: string) => void;
}) {
  const count = (b: Basis) => relationships.filter((r) => r.basis === b).length;
  const line = (b: string) => {
    const s = stroke(b);
    return <svg aria-hidden width="34" height="10"><line x1="1" y1="5" x2="33" y2="5" stroke={s.color} strokeWidth={s.width + 0.4} strokeDasharray={s.dash} /></svg>;
  };
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px] text-ink-2">
      {(['explicit', 'inferred', 'unknown'] as const).map((b) => {
        const off = hidden.has(b);
        const body = <>{line(b)}<b className={cx('font-semibold', off && 'line-through')}>{b}</b><span className="font-mono text-xs text-muted">{count(b)}</span></>;
        return onToggle
          ? (
            <button key={b} type="button" onClick={() => onToggle(b)} aria-pressed={!off} title={off ? `Hiện mũi tên ${b}` : `Ẩn mũi tên ${b}`}
              className={cx('inline-flex items-center gap-2 rounded-full border px-2.5 py-0.5 transition-opacity', off ? 'border-dashed border-line opacity-45' : 'border-line bg-plate hover:border-ink')}>
              {body}
            </button>
          )
          : <span key={b} className="inline-flex items-center gap-2 px-1">{body}</span>;
      })}
      {hasShared && <span className="ml-2 inline-flex items-center gap-2"><span className="inline-block h-3 w-6 rounded-sm border-2 border-dashed border-info/60 bg-info-soft" />shared: được hầu hết component dùng; dây chỉ hiện khi chọn</span>}
      {!compact && <span className="text-muted sm:ml-auto">Bấm basis để ẩn/hiện · rê chuột để làm nổi · bấm node để xem chi tiết · Esc để bỏ chọn</span>}
    </div>
  );
}

// ------------------------------------------------------------------ panel under the map

function Detail({ c, relationships, comp, onPick }: { c: Component; relationships: Relationship[]; comp: Map<string, Component>; onPick: (id: string) => void }) {
  const uses = relationships.filter((r) => r.from === c.id && comp.has(r.to));
  const usedBy = relationships.filter((r) => r.to === c.id && comp.has(r.from));
  const external = c.kind === 'external_system';
  return (
    <section className="grid gap-4 rounded-lg border-2 border-ink bg-plate p-5 animate-enter">
      <header className="grid gap-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-[3px] bg-ink px-2 py-0.5 font-mono text-xs font-bold text-lamp-yellow">{c.id}</span>
          <h3 className={cx(DISPLAY, 'text-[28px]')}>{c.name}</h3>
          {external && <Pill>external</Pill>}
        </div>
        <p className="max-w-[90ch] text-ink-2">{c.purpose}</p>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <Flows title="Dùng" hint="component này phụ thuộc vào" items={uses} other={(r) => r.to} arrow="→" comp={comp} onPick={onPick} />
        <Flows title="Được dùng bởi" hint="phụ thuộc vào component này" items={usedBy} other={(r) => r.from} arrow="←" comp={comp} onPick={onPick} />
      </div>

      {c.responsibilities.length > 0 && (
        <details open={c.responsibilities.length <= 4} className="group rounded-md bg-plate-2 px-3.5 py-2.5">
          <summary className={cx(LABEL, 'cursor-pointer select-none text-ink-2')}>Responsibilities · {c.responsibilities.length}</summary>
          <ul className="mt-2.5 grid gap-2">
            {c.responsibilities.map((r) => (
              <li key={r.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-2.5 text-[13.5px]">
                <span className="font-mono text-[11.5px] font-semibold text-muted">{r.id}</span>
                <span>{r.text}</span>
                <span className="flex flex-wrap justify-end gap-1"><BasisPill basis={r.basis} /><Reqs ids={r.sourceRequirementIds} max={3} /></span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {c.boundaryRationale && <p className="text-[13px] text-muted"><b className="text-ink-2">Ranh giới: </b>{c.boundaryRationale}</p>}
    </section>
  );
}

function Flows({ title, hint, items, other, arrow, comp, onPick }: {
  title: string; hint: string; items: Relationship[]; other: (r: Relationship) => string; arrow: string; comp: Map<string, Component>; onPick: (id: string) => void;
}) {
  return (
    <div className="grid content-start gap-2">
      <h4 className={LABEL}>{title} · {items.length} <span className="normal-case tracking-normal">— {hint}</span></h4>
      {items.length === 0 && <p className="text-[13.5px] text-muted">Không có.</p>}
      {items.map((r) => (
        <FlowRow key={r.id} r={r} name={comp.get(other(r))!.name} arrow={arrow} onPick={() => onPick(other(r))} />
      ))}
    </div>
  );
}

function FlowRow({ r, name, arrow, onPick }: { r: Relationship; name: string; arrow: string; onPick: () => void }) {
  const s = stroke(r.basis);
  return (
    <div className="grid gap-1 rounded-md border-l-4 bg-plate-2 px-3 py-2" style={{ borderLeftColor: s.color }}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onPick} className="font-semibold text-ink underline decoration-line underline-offset-2 hover:decoration-ink">{arrow} {name}</button>
        <span className="ml-auto flex flex-wrap items-center gap-1"><BasisPill basis={r.basis} /><Reqs ids={r.sourceRequirementIds} max={3} /></span>
      </div>
      <p className="text-[13.5px] text-ink-2">{r.capability}</p>
      {r.rationale && (
        <details className="text-[12.5px] text-muted">
          <summary className="cursor-pointer select-none">Lý do</summary>
          <p className="mt-1">{r.rationale}</p>
        </details>
      )}
    </div>
  );
}

/** Shown while nothing is selected: what needs a BA's eye first. */
function Attention({ relationships, components, comp, onPick }: { relationships: Relationship[]; components: Component[]; comp: Map<string, Component>; onPick: (id: string) => void }) {
  const unknownRels = relationships.filter((r) => r.basis === 'unknown' && comp.has(r.from) && comp.has(r.to));
  const unknownResp = components.flatMap((c) => c.responsibilities.filter((r) => r.basis === 'unknown').map((r) => ({ c, r })));
  const items: ReactNode[] = [
    ...unknownRels.map((r) => (
      <li key={r.id} className="grid gap-0.5 rounded-md border-l-4 border-bad bg-plate-2 px-3 py-2">
        <span className="text-[13.5px]">
          <button type="button" onClick={() => onPick(r.from)} className="font-semibold underline decoration-line underline-offset-2">{comp.get(r.from)!.name}</button>
          {' → '}
          <button type="button" onClick={() => onPick(r.to)} className="font-semibold underline decoration-line underline-offset-2">{comp.get(r.to)!.name}</button>
        </span>
        <span className="text-[13.5px] text-ink-2">{r.capability}</span>
      </li>
    )),
    ...unknownResp.map(({ c, r }) => (
      <li key={r.id} className="grid gap-0.5 rounded-md border-l-4 border-bad bg-plate-2 px-3 py-2">
        <button type="button" onClick={() => onPick(c.id)} className="justify-self-start text-[13.5px] font-semibold underline decoration-line underline-offset-2">{c.name} · {r.id}</button>
        <span className="text-[13.5px] text-ink-2">{r.text}</span>
      </li>
    )),
  ];
  return (
    <section className="grid gap-3 rounded-lg border border-line bg-plate p-5">
      <p className="text-ink-2">Chọn một component trên sơ đồ để xem purpose, các dependency (kèm capability, source) và responsibilities.</p>
      {items.length > 0 && (
        <>
          <h4 className={cx(LABEL, 'text-bad')}>Cần BA xác nhận · {items.length} mục chưa có source</h4>
          <ul className="grid gap-2 md:grid-cols-2">{items}</ul>
        </>
      )}
    </section>
  );
}
