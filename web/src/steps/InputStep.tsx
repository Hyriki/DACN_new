import { useState } from 'react';
import type { Requirement } from '../api';
import { useRun } from '../context';
import { Card, cx, Empty, Loading, Pill, Tabs, tone } from '../ui';
import { StepPage } from './StepPage';

type Group = 'functional_requirements' | 'non_functional_requirements' | 'constraints';

export function InputStep() {
  const { input } = useRun();
  const [group, setGroup] = useState<Group>('functional_requirements');
  const [query, setQuery] = useState('');

  if (!input) return <StepPage step="0-input"><Loading /></StepPage>;
  const q = query.trim().toLowerCase();
  const list: Requirement[] = (input[group] ?? []).filter((r) => !q || `${r.id} ${r.title ?? ''} ${r.text}`.toLowerCase().includes(q));

  return (
    <StepPage step="0-input">
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={input.title} sub="Context của hệ thống, nguyên văn từ BA">
          <p className="text-[15.5px] leading-relaxed text-ink-2">{input.context ?? '–'}</p>
        </Card>
        <Card title="Actors & metric priorities">
          <div className="mb-3.5 flex flex-wrap gap-1">{(input.actors ?? []).map((a) => <Pill key={a} t="ink">{a}</Pill>)}</div>
          <ol className="grid list-decimal gap-1 pl-6">
            {(input.design_preferences?.metric_priorities ?? []).map((m) => <li key={m}><code className="font-mono text-sm">{m}</code></li>)}
          </ol>
        </Card>
      </div>

      <Card
        title="Requirements"
        sub="Snapshot đã qua kiểm tra của bước 0; mọi record ở các bước sau đều trỏ về các ID này."
        right={<input type="search" aria-label="Tìm requirement theo ID hoặc nội dung" className="w-full rounded-md border-2 border-ink bg-plate px-3 py-2 text-ink sm:w-72" placeholder="Tìm theo ID hoặc nội dung…" value={query} onChange={(e) => setQuery(e.target.value)} />}
      >
        <Tabs value={group} onChange={setGroup} tabs={[
          { key: 'functional_requirements', label: 'Functional', count: input.functional_requirements.length },
          { key: 'non_functional_requirements', label: 'Non-functional', count: input.non_functional_requirements.length },
          { key: 'constraints', label: 'Constraints', count: input.constraints.length },
        ]} />
        {list.length === 0 ? <div className="mt-4"><Empty>Không có requirement khớp.</Empty></div> : (
          <div className="mt-2 grid">
            {list.map((r) => (
              <article key={r.id} className="grid gap-1.5 border-b border-line-2 px-1 py-3.5 sm:grid-cols-[120px_minmax(0,1fr)_auto] sm:gap-4">
                <code className="justify-self-start rounded-[3px] bg-enamel px-2 py-0.5 font-mono text-sm font-bold text-lamp-yellow">{r.id}</code>
                <div>
                  {r.title && <h4 className="mb-0.5 font-display text-lg font-bold uppercase tracking-wide">{r.title}</h4>}
                  <p>{r.text}</p>
                  {r.acceptance_criteria.length > 0 && (
                    <ul className="mt-2 grid gap-1 text-[15px] text-ink-2">
                      {r.acceptance_criteria.map((a, i) => <li key={i}><span className="mr-1.5 font-mono text-[12.5px] font-bold text-muted">AC{i + 1}</span>{a}</li>)}
                    </ul>
                  )}
                </div>
                {r.priority && <Pill t={tone('priority', r.priority)} className={cx('justify-self-start')}>{r.priority}</Pill>}
              </article>
            ))}
          </div>
        )}
      </Card>
    </StepPage>
  );
}
