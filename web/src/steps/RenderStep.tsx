import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { api } from '../api';
import { useRun } from '../context';
import { STOP_LABEL } from '../meta';
import { Button, Card, cx, DISPLAY, Empty, linkButton } from '../ui';
import { ComponentGrid } from './ComponentsStep';
import { StepPage } from './StepPage';

export function RenderStep() {
  const { detail } = useRun();
  const model = detail.model;
  return (
    <StepPage step="8-render" rawPath={model ? '8-render/input.json' : null}>
      {!detail.hasSvg ? <Empty>Chưa có diagram: bước 8 chưa chạy trong run này.</Empty> : <DiagramViewer />}
      {model && (
        <>
          {model.openIssueIds.length > 0 && (
            <div className="rounded-md border-2 border-l-[10px] border-ink border-l-lamp-red bg-plate px-4 py-3.5 text-ink-2">
              Vòng 7 → 5–6 dừng vì <b>{STOP_LABEL[model.stopped] ?? model.stopped}</b>; còn {model.openIssueIds.length} issue mở (<code className="font-mono text-meta">{model.openIssueIds.join(', ')}</code>). Theo report, điều này không có nghĩa là model đã hoàn chỉnh; các issue đi cùng revision sang review.
            </div>
          )}
          <Card title={`Model revision ${model.revision}`} sub={`${model.components.length} component · ${model.relationships.length} dependency`}>
            <ComponentGrid components={model.components} />
          </Card>
        </>
      )}
    </StepPage>
  );
}

const clamp = (z: number) => Math.min(6, Math.max(0.3, z));

export function DiagramViewer({ compact = false, tall = false }: { compact?: boolean; tall?: boolean }) {
  const { detail, caseName, run } = useRun();
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const src = api.svgUrl(caseName, run, `${detail.model?.revision ?? 0}-${detail.summary?.rows.length ?? 0}`);

  // React's onWheel is passive, so preventDefault there cannot stop the browser's own page zoom.
  // A non-passive native listener keeps Ctrl/⌘ + wheel on the diagram only.
  useEffect(() => {
    const el = canvas.current;
    if (!el || compact) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => clamp(z * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [compact]);

  const down = (e: PointerEvent) => {
    if (compact) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };
  const move = (e: PointerEvent) => {
    if (drag.current) setPan({ x: drag.current.px + e.clientX - drag.current.x, y: drag.current.py + e.clientY - drag.current.y });
  };
  const end = () => {
    drag.current = null;
  };
  const reset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <div className={cx('overflow-hidden rounded-[10px] bg-relay', compact ? 'border-2 border-panel-rim' : 'border-[3px] border-panel-rim shadow-[0_18px_40px_rgba(22,32,26,0.28)]')}>
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-relay-ink">
          <span className={cx(DISPLAY, 'text-heading text-white')}>Component diagram · revision {detail.model?.revision ?? '?'}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="ghost-dark" onClick={() => setZoom((z) => clamp(z / 1.25))} aria-label="Thu nhỏ">−</Button>
            <span className="min-w-[50px] text-center font-mono text-meta text-lamp-yellow">{Math.round(zoom * 100)}%</span>
            <Button variant="ghost-dark" onClick={() => setZoom((z) => clamp(z * 1.25))} aria-label="Phóng to">+</Button>
            <Button variant="ghost-dark" onClick={reset}>Vừa khung</Button>
            <a className={linkButton(true)} href={src} target="_blank" rel="noreferrer">Mở SVG</a>
            <a className={linkButton(true)} href={api.pumlUrl(caseName, run)} target="_blank" rel="noreferrer">PlantUML</a>
          </div>
        </div>
      )}
      <div
        ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onDoubleClick={reset}
        className={cx('grid touch-none place-items-center overflow-hidden rounded bg-paper-grid', compact ? cx('m-1.5 cursor-default', tall ? 'h-[460px]' : 'h-[280px]') : 'mx-2 h-[70vh] min-h-[440px] cursor-grab active:cursor-grabbing')}
      >
        <img src={src} alt="Component diagram" draggable={false} className="max-h-full max-w-full origin-center select-none transition-transform duration-75" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }} />
      </div>
      {!compact && <p className="px-3.5 py-2 font-mono text-meta text-relay-ink-2">Kéo để di chuyển · Ctrl/⌘ + cuộn để zoom · nhấp đúp để về vừa khung</p>}
    </div>
  );
}
