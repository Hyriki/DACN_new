import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { clampScale, type Offset } from './zoom';

// Dragging moves the drawing, Ctrl/⌘ + wheel zooms it, a double click goes back to the start view.
// With the area focused, arrow keys pan and + / - zoom. A press that does not turn into a drag is
// reported as a click, with the point it happened at. The zoom is the drawing's scale (1 = drawn size).

/** How far the pointer may move, in pixels, before a press counts as a drag. */
const DRAG_THRESHOLD = 4;
/** How far one arrow key press pans, in pixels. */
const KEY_STEP = 48;

interface PanZoom {
  zoom: number;
  /** CSS transform for the element that is moved and scaled (after centring it). */
  transform: string;
  zoomIn: () => void;
  zoomOut: () => void;
  /** Shows the drawing at `scale`, centred or moved by `offset` from the centre. */
  view: (scale: number, offset?: Offset) => void;
  /** Handlers for the area that receives the gestures. */
  handlers: {
    onPointerDown: (e: PointerEvent) => void;
    onPointerMove: (e: PointerEvent) => void;
    onPointerUp: (e: PointerEvent) => void;
    onPointerCancel: () => void;
    onDoubleClick: () => void;
    onKeyDown: (e: KeyboardEvent) => void;
  };
}

/** `onHome` is the start view, for a double click; `onFit` the whole drawing, for the 0 key. */
export function usePanZoom(area: RefObject<HTMLElement | null>, onClick: (x: number, y: number) => void, onHome: () => void, onFit: () => void): PanZoom {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);

  // React's onWheel is passive; a native listener keeps Ctrl/⌘ + wheel on the drawing only.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => clampScale(z * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [area]);

  const view = (scale: number, offset: Offset = { x: 0, y: 0 }) => {
    setZoom(clampScale(scale));
    setPan(offset);
  };
  const zoomIn = () => setZoom((z) => clampScale(z * 1.25));
  const zoomOut = () => setZoom((z) => clampScale(z / 1.25));
  const keys: Record<string, () => void> = {
    ArrowLeft: () => setPan((p) => ({ ...p, x: p.x + KEY_STEP })),
    ArrowRight: () => setPan((p) => ({ ...p, x: p.x - KEY_STEP })),
    ArrowUp: () => setPan((p) => ({ ...p, y: p.y + KEY_STEP })),
    ArrowDown: () => setPan((p) => ({ ...p, y: p.y - KEY_STEP })),
    '+': zoomIn,
    '=': zoomIn,
    '-': zoomOut,
    '0': onFit,
  };

  return {
    zoom,
    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
    zoomIn,
    zoomOut,
    view,
    handlers: {
      onPointerDown: (e) => {
        if (e.button !== 0) return;
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y, moved: false };
      },
      onPointerMove: (e) => {
        const d = drag.current;
        if (!d) return;
        if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > DRAG_THRESHOLD) d.moved = true;
        if (d.moved) setPan({ x: d.panX + e.clientX - d.x, y: d.panY + e.clientY - d.y });
      },
      onPointerUp: (e) => {
        const d = drag.current;
        drag.current = null;
        if (d && !d.moved) onClick(e.clientX, e.clientY);
      },
      onPointerCancel: () => {
        drag.current = null;
      },
      onDoubleClick: onHome,
      onKeyDown: (e) => {
        const act = keys[e.key];
        if (!act || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        act();
      },
    },
  };
}
