import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { api, type Finding } from '../api';
import { useRun } from '../context';
import { STOP_LABEL } from '../meta';
import { Button, cx, FindingList, INPUT, Lamp, linkButton } from '../ui';
import { ComponentPlates } from './Modelling';
import { Fold } from './Analysis';
import { PLATE, Section } from './Section';

// Steps 8-9: the drawn diagram of the last revision, and the user's decision on it.

const clamp = (z: number) => Math.min(6, Math.max(0.3, z));

export function DiagramSection() {
  const { detail } = useRun();
  const model = detail.model;
  return (
    <Section step="8-render" rawPath={model ? '8-render/input.json' : null}
      title={model ? `Diagram của revision ${model.revision}.` : 'Chưa có diagram.'}
      lead={model ? `${model.components.length} component và ${model.relationships.length} dependency, vẽ bằng code cố định: model → PlantUML → SVG. Nét liền là explicit, nét đứt là inferred.` : undefined}>
      {detail.hasSvg && <DiagramViewer />}
      {model && (
        <div className="mt-6">
          <Fold title={`${model.components.length} component của revision ${model.revision}`}>
            <ComponentPlates components={model.components} />
          </Fold>
        </div>
      )}
    </Section>
  );
}

function DiagramViewer() {
  const { detail, caseName, run } = useRun();
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const src = api.svgUrl(caseName, run, `${detail.model?.revision ?? 0}-${detail.summary?.rows.length ?? 0}`);

  // React's onWheel is passive; a native listener keeps Ctrl/⌘ + wheel on the diagram only.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => clamp(z * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const down = (e: PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };
  const move = (e: PointerEvent) => {
    if (drag.current) setPan({ x: drag.current.px + e.clientX - drag.current.x, y: drag.current.py + e.clientY - drag.current.y });
  };
  const end = () => (drag.current = null);
  const reset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <figure className="m-0 overflow-hidden rounded-[10px] border-[10px] border-enamel bg-enamel shadow-[0_24px_50px_rgba(22,32,26,0.3)]">
      <div ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onDoubleClick={reset}
        className="grid h-[72vh] min-h-[460px] cursor-grab touch-none place-items-center overflow-hidden rounded-[3px] bg-paper-grid active:cursor-grabbing">
        <img src={src} alt="Component diagram" draggable={false} className="max-h-full max-w-full origin-center select-none transition-transform duration-75" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }} />
      </div>
      <figcaption className="flex flex-wrap items-center gap-2 px-1 pb-0.5 pt-2.5 text-meta text-relay-ink-2">
        <Button variant="ghost-dark" size="sm" onClick={() => setZoom((z) => clamp(z / 1.25))} aria-label="Thu nhỏ">−</Button>
        <span className="min-w-[46px] text-center font-mono text-lamp-yellow">{Math.round(zoom * 100)}%</span>
        <Button variant="ghost-dark" size="sm" onClick={() => setZoom((z) => clamp(z * 1.25))} aria-label="Phóng to">+</Button>
        <Button variant="ghost-dark" size="sm" onClick={reset}>Vừa khung</Button>
        <span className="mx-2 hidden md:inline">kéo để di chuyển · Ctrl/⌘ + cuộn để zoom</span>
        <span className="ml-auto flex gap-2">
          <a className={cx(linkButton(true), '!px-2.5 !py-0.5')} href={src} target="_blank" rel="noreferrer">SVG</a>
          <a className={cx(linkButton(true), '!px-2.5 !py-0.5')} href={api.pumlUrl(caseName, run)} target="_blank" rel="noreferrer">PlantUML</a>
        </span>
      </figcaption>
    </figure>
  );
}

export function ReviewSection() {
  const { detail, caseName, run, reload } = useRun();
  const pkg = detail.package;
  const [comment, setComment] = useState('');
  const [findings, setFindings] = useState<Finding[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = pkg ? detail.reviews.filter((r) => r.revision === pkg.revision).at(-1) : undefined;

  const send = async (decision: 'accept' | 'reject') => {
    if (!pkg) return;
    setBusy(true);
    try {
      const res = await api.review(caseName, run, { revision: pkg.revision, decision, comment });
      setFindings(res.findings);
      setError(null);
      if (res.ok) setComment('');
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section step="9-review" rawPath={detail.reviews.length ? '9-review/reviews.json' : null}
      title={!pkg?.rendered ? 'Chưa có gì để review.' : latest ? `Revision ${pkg.revision} đã ${latest.decision === 'accept' ? 'được accept' : 'bị reject'}.` : `Revision ${pkg.revision} chờ quyết định.`}
      lead="Quyết định chỉ áp dụng cho revision đang vẽ. Mỗi lần gửi thêm một record; record cũ không bị ghi đè. Code hay LLM không thay được quyết định này.">
      {pkg?.rendered && (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
          <div className={cx(PLATE, 'grid gap-4 p-6')}>
            <p className="flex items-center gap-3 font-display text-heading font-bold uppercase">
              <Lamp color={latest ? (latest.decision === 'accept' ? 'green' : 'red') : 'yellow'} className="size-4" />
              {latest ? (latest.decision === 'accept' ? 'Accepted' : 'Rejected') : 'Chờ quyết định'}
            </p>
            {pkg.openIssueIds.length > 0 && (
              <p className="text-meta text-enamel-2">Vòng lặp dừng vì {STOP_LABEL[pkg.stopped] ?? pkg.stopped}; {pkg.openIssueIds.length} issue còn mở đi kèm revision: <span className="font-mono">{pkg.openIssueIds.join(', ')}</span></p>
            )}
            <textarea rows={3} aria-label="Comment cho quyết định review" placeholder="Comment (khi reject: cần đổi gì)" value={comment} onChange={(e) => setComment(e.target.value)} className={INPUT} />
            <div className="flex flex-wrap gap-3">
              <Button variant="accept" disabled={busy || detail.state === 'running'} onClick={() => send('accept')}>Accept rev {pkg.revision}</Button>
              <Button variant="reject" disabled={busy || detail.state === 'running'} onClick={() => send('reject')}>Reject</Button>
            </div>
            {error && <p className="text-meta text-bad">{error}</p>}
            {findings.length > 0 && <FindingList findings={findings} />}
          </div>
          <div>
            <h3 className="border-t-2 border-ink pt-3 font-display text-subheading font-bold uppercase tracking-[0.04em]">Lịch sử</h3>
            {detail.reviews.length === 0 ? <p className="mt-3 text-muted">Chưa có record nào.</p> : (
              <ol className="mt-2">
                {[...detail.reviews].reverse().map((r) => (
                  <li key={r.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 border-b border-line py-3">
                    <Lamp color={r.decision === 'accept' ? 'green' : 'red'} className="mt-1.5 size-3" label={r.decision} />
                    <div>
                      <p className="font-mono text-meta text-muted">{r.id} · rev {r.revision} · {new Date(r.reviewedAt).toLocaleString('vi-VN')}</p>
                      <p className="text-ink">{r.decision}{r.comment ? `: ${r.comment}` : ''}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </Section>
  );
}
