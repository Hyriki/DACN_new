import { useEffect, useRef, useState } from 'react';
import { cleanSvg, cx, Sheet, Spinner, usePanZoom } from '../../ui';

// The deployment diagram (14-deployment/rev-<n>/deployment.svg), mounted as real SVG so a click on a node or an
// artifact selects it for the drill-down. PlantUML names each element by its dotted alias path (ENV1.N1.A1), so
// the last segment is the record id. Drag to pan, Ctrl/⌘ + wheel to zoom, double click to fit.

const SELECTED_CSS = '[data-selected] > rect, [data-selected] > path, [data-selected] > polygon { stroke: #1f4fe0; stroke-width: 3; }';

interface Props {
  src: string;
  /** Ids that can be selected (nodes and artifacts). */
  ids: Set<string>;
  selected: string | null;
  onSelect: (id: string | null) => void;
}

export function DeploymentDiagram({ src, ids, selected, onSelect }: Props) {
  const area = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  const click = (x: number, y: number) => {
    const hit = document.elementsFromPoint(x, y).map((n) => n.closest('[data-qualified-name]')).find((g) => g && ids.has(idOf(g)));
    const id = hit ? idOf(hit) : null;
    onSelect(id === selected ? null : id);
  };
  const view = usePanZoom(area, click);

  useEffect(() => {
    let live = true;
    setState('loading');
    fetch(src)
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error(String(res.status)))))
      .then((text) => {
        if (!live || !host.current) return;
        const parsed = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
        if (parsed.nodeName.toLowerCase() !== 'svg') throw new Error('not an svg');
        cleanSvg(parsed);
        const svg = document.importNode(parsed, true) as unknown as SVGSVGElement;
        for (const attribute of ['width', 'height', 'style']) svg.removeAttribute(attribute);
        svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        svg.setAttribute('class', 'block size-full');
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', 'Deployment diagram');
        const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
        style.textContent = SELECTED_CSS;
        svg.prepend(style);
        host.current.replaceChildren(svg);
        setState('ready');
      })
      .catch(() => live && setState('failed'));
    return () => { live = false; };
  }, [src]);

  useEffect(() => {
    const root = host.current;
    if (!root || state !== 'ready') return;
    for (const g of root.querySelectorAll('[data-selected]')) g.removeAttribute('data-selected');
    if (!selected) return;
    for (const g of root.querySelectorAll('[data-qualified-name]')) if (idOf(g) === selected) g.setAttribute('data-selected', '');
  }, [selected, state]);

  return (
    <Sheet strip={['Deployment diagram', selected ? `selected ${selected}` : 'click a node or artifact']}>
      <div ref={area} {...view.handlers} className="relative grid h-[460px] cursor-grab touch-none place-items-center overflow-hidden bg-sheet active:cursor-grabbing">
        {state === 'failed' ? <img src={src} alt="Deployment diagram" className="max-h-full max-w-full" /> : (
          <div className="absolute inset-0 p-3" style={{ transform: view.transform }}><div ref={host} className="size-full" /></div>
        )}
        {state === 'loading' && <span className="absolute inline-flex items-center gap-2 text-ink-2"><Spinner />Loading diagram…</span>}
        <div onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
          className="absolute bottom-2 left-2 flex cursor-default items-center border border-ink bg-sheet font-mono text-meta">
          <button type="button" aria-label="Zoom out" onClick={view.zoomOut} className={cx(BTN, 'size-[30px]')}>−</button>
          <span className="min-w-[46px] text-center">{Math.round(view.zoom * 100)}%</span>
          <button type="button" aria-label="Zoom in" onClick={view.zoomIn} className={cx(BTN, 'size-[30px]')}>+</button>
          <button type="button" onClick={view.reset} className={cx(BTN, 'h-[30px] border-l border-ink px-2.5 font-sans')}>Fit</button>
        </div>
      </div>
    </Sheet>
  );
}

const BTN = 'border-0 bg-transparent hover:bg-wash';
const idOf = (g: Element) => (g.getAttribute('data-qualified-name') ?? '').split('.').at(-1) ?? '';
