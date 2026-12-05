import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

// Dragging moves the drawing, Ctrl/⌘ + wheel zooms it, a double click puts it back. A press that
// does not turn into a drag is reported as a click, with the point it happened at.

const MIN = 0.3;
const MAX = 6;
const clamp = (zoom: number) => Math.min(MAX, Math.max(MIN, zoom));
/** How far the pointer may move, in pixels, before a press counts as a drag. */
const DRAG_THRESHOLD = 4;

interface PanZoom {
  zoom: number;
  /** CSS transform for the element that is moved and scaled. */
  transform: string;
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
  /** Handlers for the area that receives the gestures. */
  handlers: {
    onPointerDown: (e: PointerEvent) => void;
    onPointerMove: (e: PointerEvent) => void;
    onPointerUp: (e: PointerEvent) => void;
    onPointerCancel: () => void;
    onDoubleClick: () => void;
  };
}

export function usePanZoom(area: RefObject<HTMLElement | null>, onClick: (x: number, y: number) => void): PanZoom {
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
      setZoom((z) => clamp(z * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [area]);

  const reset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return {
    zoom,
    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
    zoomIn: () => setZoom((z) => clamp(z * 1.25)),
    zoomOut: () => setZoom((z) => clamp(z / 1.25)),
    reset,
    handlers: {
      onPointerDown: (e) => {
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
      onDoubleClick: reset,
    },
  };
}
