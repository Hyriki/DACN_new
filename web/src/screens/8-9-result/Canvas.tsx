import { useEffect, useRef, useState } from 'react';
import type { Component } from '../../api/types';
import { cx, Spinner } from '../../ui';
import { mountDiagram, type Box, type MountedDiagram } from './diagram-svg';
import { usePanZoom } from './usePanZoom';

// The drawing of the model: the run's SVG with a hit area over each component. A component an
// open question touches carries the number of such questions; clicking one focuses it.

interface CanvasProps {
  /** URL of the run's diagram.svg. */
  src: string;
  components: Component[];
  /** Open questions per component id. */
  counts: Map<string, number>;
  /** The focused component, outlined. */
  focus: string | null;
  onFocus: (id: string | null) => void;
}

/** Room kept free around the drawing inside the canvas, in pixels: sides, and the controls below. */
const PAD = { x: 32, y: 76 };
/** A small diagram is enlarged to fill the canvas, but not beyond this. */
const MAX_FIT = 1.7;

export function Canvas({ src, components, counts, focus, onFocus }: CanvasProps) {
  const area = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [areaSize, setAreaSize] = useState<{ w: number; h: number } | null>(null);
  const [diagram, setDiagram] = useState<MountedDiagram | null>(null);
  const [failed, setFailed] = useState(false);

  // A press that is not a drag: the component under it, or nothing.
  const click = (x: number, y: number) => {
    const hit = document.elementsFromPoint(x, y).find((n): n is HTMLElement => n instanceof HTMLElement && n.dataset.component !== undefined);
    const id = hit?.dataset.component ?? null;
    onFocus(id === focus ? null : id);
  };
  const view = usePanZoom(area, click);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setAreaSize({ w: el.clientWidth, h: el.clientHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let live = true;
    setFailed(false);
    fetch(src)
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error(String(res.status)))))
      .then((text) => live && host.current && setDiagram(mountDiagram(host.current, text, components)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [src, components]);

  const fit = areaSize && diagram ? Math.min((areaSize.w - PAD.x) / diagram.size.w, (areaSize.h - PAD.y) / diagram.size.h, MAX_FIT) : 0;
  const drawn = diagram ? { width: diagram.size.w * fit, height: diagram.size.h * fit } : { width: 0, height: 0 };

  return (
    <div className="flex min-h-[260px] flex-1 flex-col">
      <div ref={area} {...view.handlers} className="relative grid min-h-0 flex-1 cursor-grab touch-none place-items-center overflow-hidden active:cursor-grabbing">
        {failed ? <img src={src} alt="Component diagram" className="max-h-full max-w-full" /> : (
          <div className="relative flex-none" style={{ ...drawn, transform: view.transform }}>
            <div ref={host} className="size-full" />
            {diagram?.boxes.map((b) => <HitArea key={b.id} box={b} open={counts.get(b.id) ?? 0} focused={focus === b.id} />)}
          </div>
        )}
        {!diagram && !failed && <span className="absolute inline-flex items-center gap-2 text-ink-2"><Spinner />Loading diagram…</span>}
        <ZoomControls zoom={view.zoom} onIn={view.zoomIn} onOut={view.zoomOut} onReset={view.reset} />
      </div>
      <Legend />
    </div>
  );
}

/** A component of the drawing: found by clicks through data-component, and badged with its open questions. */
function HitArea({ box, open, focused }: { box: Box; open: number; focused: boolean }) {
  const outline = focused ? 'outline outline-2 outline-offset-2 outline-accent' : 'hover:outline hover:outline-1 hover:outline-offset-2 hover:outline-rule';
  return (
    <div data-component={box.id} title={box.name} className={cx('absolute rounded-[3px]', outline)}
      style={{ left: `${box.x}%`, top: `${box.y}%`, width: `${box.w}%`, height: `${box.h}%` }}>
      {open > 0 && (
        <span title={`Open questions touching ${box.name}: ${open}`}
          className="pointer-events-none absolute right-0 top-0 grid size-[26px] -translate-y-1/2 translate-x-1/2 place-items-center rounded-full border-2 border-white bg-wait font-mono text-meta font-semibold leading-none text-white">
          {open}
        </span>
      )}
    </div>
  );
}

function ZoomControls({ zoom, onIn, onOut, onReset }: { zoom: number; onIn: () => void; onOut: () => void; onReset: () => void }) {
  const button = 'border-0 bg-transparent hover:bg-wash';
  return (
    // Presses on the controls must not start a drag or reset the view.
    <div onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
      className="absolute bottom-2 left-0 flex cursor-default items-center border border-ink bg-sheet font-mono text-meta">
      <button type="button" aria-label="Zoom out" onClick={onOut} className={cx(button, 'size-[30px]')}>−</button>
      <span className="min-w-[46px] text-center">{Math.round(zoom * 100)}%</span>
      <button type="button" aria-label="Zoom in" onClick={onIn} className={cx(button, 'size-[30px]')}>+</button>
      <button type="button" onClick={onReset} className={cx(button, 'h-[30px] border-l border-ink px-2.5 font-sans')}>Fit</button>
    </div>
  );
}

const LINES = [
  { text: 'explicit', className: 'bg-ink' },
  { text: 'inferred', className: 'bg-inferred' },
  { text: 'unknown (?)', className: 'bg-[#d9480f]' },
];
const Legend = () => (
  <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 pt-1 text-meta text-ink-2">
    <span className="inline-flex items-center gap-1.5"><span aria-hidden className="size-4 rounded-full bg-wait" />open questions touching the component</span>
    {LINES.map((l) => (
      <span key={l.text} className="inline-flex items-center gap-1.5"><span aria-hidden className={cx('h-0.5 w-[18px]', l.className)} />{l.text}</span>
    ))}
    <span className="hidden text-muted xl:inline">drag to pan · Ctrl/⌘ + scroll to zoom · click a component to filter questions</span>
  </div>
);
