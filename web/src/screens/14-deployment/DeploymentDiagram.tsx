import { useEffect, useRef, useState } from 'react';
import { cleanSvg, Sheet, Spinner, ZoomFrame } from '../../ui';

// The deployment diagram (14-deployment/rev-<n>/deployment.svg), mounted as real SVG so a click on a node or an
// artifact selects it for the drill-down. PlantUML names each element by its dotted alias path (ENV1.N1.A1), so
// the last segment is the record id. It opens at a readable zoom (ui/ZoomFrame); Fit shows all of it.

const SELECTED_CSS = '[data-selected] > rect, [data-selected] > path, [data-selected] > polygon { stroke: #1f4fe0; stroke-width: 3; }';

interface Props {
  src: string;
  /** Ids that can be selected (nodes and artifacts). */
  ids: Set<string>;
  selected: string | null;
  onSelect: (id: string | null) => void;
}

export function DeploymentDiagram({ src, ids, selected, onSelect }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  const click = (x: number, y: number) => {
    const hit = document.elementsFromPoint(x, y).map((n) => n.closest('[data-qualified-name]')).find((g) => g && ids.has(idOf(g)));
    const id = hit ? idOf(hit) : null;
    onSelect(id === selected ? null : id);
  };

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
        setSize(sizeOf(svg));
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
      {state === 'failed' ? <img src={src} alt="Deployment diagram" className="max-h-[460px] max-w-full" /> : (
        <ZoomFrame size={size} resetKey={src} label="Deployment diagram" onClick={click} className="h-[460px] bg-sheet"
          overlay={state === 'loading' && <span className="absolute inset-0 grid place-items-center text-ink-2"><span className="inline-flex items-center gap-2"><Spinner />Loading diagram…</span></span>}>
          <div ref={host} className="size-full" />
        </ZoomFrame>
      )}
    </Sheet>
  );
}

/** The drawing's own size: its viewBox, else what it covers. */
const sizeOf = (svg: SVGSVGElement) => {
  const box = svg.viewBox.baseVal;
  if (box && box.width > 0 && box.height > 0) return { w: box.width, h: box.height };
  const drawn = svg.getBBox();
  return { w: Math.max(1, drawn.width), h: Math.max(1, drawn.height) };
};
const idOf = (g: Element) => (g.getAttribute('data-qualified-name') ?? '').split('.').at(-1) ?? '';
