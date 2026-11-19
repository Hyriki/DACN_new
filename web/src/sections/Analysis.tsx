import { useState } from 'react';
import { api, type Requirement, type WorkflowAnalysis } from '../api';
import { useFile, useRun } from '../context';
import { label } from '../meta';
import { Button, cx, INPUT, Ids, Lamp, Loading, Reqs, tone, toneLamp } from '../ui';
import { Row, Rows, Section, useMore } from './Section';

// Steps 0-2: what came in, what the BA was asked, and the workflows the LLM read out of it.

type Group = 'functional_requirements' | 'non_functional_requirements' | 'constraints';
const GROUPS: { key: Group; label: string }[] = [
  { key: 'functional_requirements', label: 'Functional' },
  { key: 'non_functional_requirements', label: 'Non-functional' },
  { key: 'constraints', label: 'Constraint' },
];

export function InputSection() {
  const { input } = useRun();
  const [group, setGroup] = useState<Group>('functional_requirements');
  const list: Requirement[] = input?.[group] ?? [];
  const { shown, more } = useMore(list, 6);
  if (!input) return <Section step="0-input" title="Input"><Loading /></Section>;
  const total = input.functional_requirements.length + input.non_functional_requirements.length + input.constraints.length;

  return (
    <Section step="0-input" title={`${total} requirement vào pipeline.`}>
      <Rows>
        <Row term="Actors">{(input.actors ?? []).join(' · ')}</Row>
        <Row term="Metric priorities">
          <ol className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-meta">
            {(input.design_preferences?.metric_priorities ?? []).map((m, i) => <li key={m}>{i + 1}. {m}</li>)}
          </ol>
        </Row>
        <Row term="Requirements" sub={
          <div className="mt-2 flex flex-wrap gap-1.5">
            {GROUPS.map((g) => (
              <button key={g.key} onClick={() => setGroup(g.key)} aria-pressed={group === g.key}
                className={cx('rounded-[3px] border-2 border-ink px-2 py-0.5 font-display font-bold uppercase tracking-[0.1em]', group === g.key ? 'bg-ink text-plate' : 'text-ink')}>
                {g.label} {input[g.key].length}
              </button>
            ))}
          </div>
        }>
          <ul className="grid gap-3">
            {shown.map((r) => (
              <li key={r.id} className="grid grid-cols-[100px_minmax(0,1fr)] gap-3">
                <code className="pt-0.5 font-mono text-meta font-bold text-ink">{r.id}</code>
                <span>{r.text}{r.priority === 'must' && <span className="ml-2 font-mono text-meta text-muted">must</span>}</span>
              </li>
            ))}
          </ul>
          {more}
        </Row>
      </Rows>
    </Section>
  );
}

export function ClarifySection() {
  const { detail, caseName, run, reload } = useRun();
  const asked = detail.issues.filter((i) => i.question !== null);
  const recorded = detail.issues.filter((i) => i.question === null);
  const editable = detail.state === 'awaiting_answers' || (detail.phase === 'build' && (detail.state === 'failed' || detail.state === 'interrupted'));
  const given = new Map((detail.answers ?? []).map((a) => [a.question, a.answer]));
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valueOf = (id: string, q: string | null) => draft[id] ?? given.get(q ?? '') ?? '';
  const { shown, more } = useMore(asked, editable ? asked.length : 5);

  const submit = async () => {
    setBusy(true);
    try {
      await api.answer(caseName, run, asked.map((i) => ({ issueId: i.id, answer: valueOf(i.id, i.question) })));
      setError(null);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section step="1-clarify" title={asked.length ? `${asked.length} câu hỏi cho BA.` : 'Không có câu hỏi cho BA.'}
      lead={`LLM tìm chỗ thiếu business fact hoặc mâu thuẫn và hỏi BA thay vì đoán. ${detail.answers?.length ?? 0}/${asked.length} câu đã có câu trả lời; ${recorded.length} design alternative chỉ được ghi nhận.`}>
      <Rows>
        {shown.map((i) => (
          <Row key={i.id} term={<span className="inline-flex items-center gap-2.5"><Lamp color={toneLamp(tone('kind', i.kind))} className="size-3" />{i.id}</span>}
            sub={<><span className="uppercase tracking-[0.08em]">{label(i.kind)}</span><div className="mt-2"><Reqs ids={i.requirementIds} max={4} /></div></>}>
            <p className="text-lead font-bold text-ink">{i.question}</p>
            <p className="mt-1.5 text-meta text-muted">{i.summary}</p>
            {editable ? (
              <textarea rows={2} aria-label={`Câu trả lời cho ${i.id}`} placeholder="Câu trả lời của BA (để trống nếu chưa biết)"
                value={valueOf(i.id, i.question)} onChange={(e) => setDraft({ ...draft, [i.id]: e.target.value })} className={cx(INPUT, 'mt-3')} />
            ) : given.has(i.question ?? '') ? (
              <p className="mt-3 border-l-2 border-ink pl-3 font-bold text-ink">{given.get(i.question ?? '')}</p>
            ) : (
              <p className="mt-2 font-mono text-meta text-muted">chưa trả lời</p>
            )}
          </Row>
        ))}
      </Rows>
      {more}
      {editable && (
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Button variant="primary" disabled={busy || detail.job !== null} onClick={submit}>{busy ? 'Đang gửi…' : 'Gửi và chạy bước 2–8'}</Button>
          {error && <span className="text-bad">{error}</span>}
        </div>
      )}
    </Section>
  );
}

export function WorkflowsSection() {
  const a = useFile<WorkflowAnalysis>('2-workflows/output.json');
  if (a === undefined) return <Section step="2-workflows" title="Workflows"><Loading /></Section>;
  if (a === null) return <Section step="2-workflows" title="Workflows chưa chạy."><span /></Section>;
  const opName = new Map(a.operations.map((o) => [o.id, o.name]));
  const dataName = new Map(a.data.map((d) => [d.id, d.name]));

  return (
    <Section step="2-workflows" title={`${a.operations.length} operation trong ${a.workflows.length} workflow.`}
      lead={`Mỗi workflow là các bước, điều kiện và ngoại lệ dạng text, kèm source requirement. Bên dưới là ${a.data.length} data record và ${a.rules.length} business rule mà các operation đọc, ghi và tuân theo.`}>
      <Rows>
        {a.workflows.map((w) => (
          <Row key={w.id} term={w.name} sub={<><span className="font-mono">{w.id} · {w.operationIds.length} operation</span><div className="mt-2"><Reqs sources={w.sources} max={4} /></div></>}>
            <Steps steps={w.steps} />
            {(w.conditions.length > 0 || w.exceptions.length > 0) && (
              <details className="mt-3">
                <summary className="cursor-pointer font-display text-meta font-bold uppercase tracking-[0.12em] text-ink">{w.conditions.length} điều kiện · {w.exceptions.length} ngoại lệ</summary>
                <ul className="mt-2 grid list-disc gap-1 pl-5 text-meta">
                  {w.conditions.map((c, i) => <li key={`c${i}`}>{c}</li>)}
                  {w.exceptions.map((c, i) => <li key={`e${i}`} className="text-bad">{c}</li>)}
                </ul>
              </details>
            )}
          </Row>
        ))}
      </Rows>
      <div className="mt-6 grid gap-2">
        <Fold title={`${a.operations.length} operation`}>
          <ul className="grid gap-2.5">
            {a.operations.map((o) => (
              <li key={o.id} className="grid gap-1 md:grid-cols-[70px_minmax(0,3fr)_minmax(0,4fr)] md:gap-4">
                <code className="font-mono text-meta font-bold">{o.id}</code>
                <span className="font-bold text-ink">{o.name}<span className="ml-2 font-normal text-muted">{o.actors.join(', ')}</span></span>
                <span className="text-meta">đọc <Ids ids={o.reads} names={dataName} kind="data" /> · ghi <Ids ids={o.writes} names={dataName} kind="data-w" /></span>
              </li>
            ))}
          </ul>
        </Fold>
        <Fold title={`${a.rules.length} business rule`}>
          <ul className="grid gap-2">
            {a.rules.map((r) => (
              <li key={r.id} className="grid grid-cols-[60px_minmax(0,1fr)] gap-3"><code className="font-mono text-meta font-bold">{r.id}</code><span>{r.text} <span className="font-mono text-meta text-muted">{r.operationIds.join(' ')}</span></span></li>
            ))}
          </ul>
        </Fold>
        <Fold title={`${a.data.length} data record`}>
          <ul className="grid gap-x-8 gap-y-1.5 md:grid-cols-2">
            {a.data.map((d) => <li key={d.id}><code className="mr-2 font-mono text-meta font-bold">{d.id}</code>{d.name} <span className="font-mono text-meta text-muted">← {d.writtenBy.map((x) => opName.get(x) ? x : x).join(' ')}</span></li>)}
          </ul>
        </Fold>
      </div>
    </Section>
  );
}

/** A collapsed block with a heavy top rule, for the long tail of a step's records. */
export function Fold({ title, dark, children }: { title: string; dark?: boolean; children: React.ReactNode }) {
  return (
    <details className={cx('group border-t-2 pt-3', dark ? 'border-relay-ink' : 'border-ink')}>
      <summary className={cx('flex cursor-pointer list-none items-center justify-between font-display text-subheading font-bold uppercase tracking-[0.04em]', dark ? 'text-white' : 'text-ink')}>
        {title}<span aria-hidden className="font-mono text-meta transition-transform group-open:rotate-45">+</span>
      </summary>
      <div className={cx('pb-4 pt-4 text-body', dark ? 'text-relay-ink' : 'text-ink-2')}>{children}</div>
    </details>
  );
}

/** A workflow's steps: the first four, the rest behind a switch. */
function Steps({ steps }: { steps: string[] }) {
  const { shown, more } = useMore(steps, 4);
  return (
    <>
      <ol className="grid list-decimal gap-1 pl-5 marker:font-mono marker:text-muted">
        {shown.map((s, i) => <li key={i}>{s}</li>)}
      </ol>
      {more}
    </>
  );
}
