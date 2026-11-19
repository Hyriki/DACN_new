import type { CharacteristicsOutput, InteractionsOutput, RestructureOutput } from '../api';
import { useComponentsAt, useFile, useRun } from '../context';
import { label, revisionsOf, STOP_LABEL } from '../meta';
import { cx, DISPLAY, Lamp, Loading, tone, toneLamp } from '../ui';
import { Fold } from './Analysis';
import { Row, Rows, Section, Tag, useMore, WRAP } from './Section';

// Steps 5-7 on a dark band, like the reference's dark section: the loop runs once per revision, so
// one switch picks the revision and the three steps below show what each did on it.

const BASIS_LAMP = { explicit: 'green', inferred: 'yellow', unknown: 'red' } as const;

export function LoopSection({ rev, setRev }: { rev: number; setRev: (r: number) => void }) {
  const { detail } = useRun();
  const revs = revisionsOf(detail, '5-interactions');
  const passes = revisionsOf(detail, '7-restructure').length;
  const current = revs.includes(rev) ? rev : revs[0] ?? 0;
  const stopped = detail.model ? STOP_LABEL[detail.model.stopped] ?? detail.model.stopped : null;

  return (
    <div id="loop" className="scroll-mt-16 bg-relay py-24 text-relay-ink">
      <div className={WRAP}>
        <Tag dark>/5–7 · report 4.3.4–4.3.5</Tag>
        <h2 className={cx(DISPLAY, 'mt-4 max-w-[22ch] text-title text-white')}>
          {revs.length === 0 ? 'Vòng lặp chưa chạy.' : passes ? `Model được sửa ${passes} lần trước khi vẽ.` : 'Model không cần sửa.'}
        </h2>
        <p className="mt-4 max-w-[62ch] text-lead text-relay-ink-2">
          Bước 5–6 kiểm model; nếu còn issue, bước 7 đề xuất patch, code áp patch và tạo revision mới, rồi 5–6 kiểm lại. Tối đa 2 lượt.{stopped ? ` Lần này dừng vì ${stopped}.` : ''}
        </p>
        {revs.length > 0 && (
          <div className="sticky top-14 z-10 -mx-4 mt-8 flex flex-wrap items-center gap-2 bg-relay px-4 py-3 sm:-mx-8 sm:px-8">
            <span className="mr-2 font-display text-meta font-bold uppercase tracking-[0.14em] text-relay-ink-2">Revision</span>
            {revs.map((r) => (
              <button key={r} onClick={() => setRev(r)} aria-pressed={r === current}
                className={cx('rounded-[3px] border-2 px-3 py-1 font-mono text-meta font-bold', r === current ? 'border-lamp-white bg-lamp-white text-enamel' : 'border-relay-line text-relay-ink hover:border-relay-ink')}>
                rev {r}
              </button>
            ))}
          </div>
        )}
        {revs.length > 0 && (
          <div className="mt-12 grid gap-24">
            <Interactions rev={current} />
            <Characteristics rev={current} />
            <Restructure rev={current} />
          </div>
        )}
      </div>
    </div>
  );
}

function Interactions({ rev }: { rev: number }) {
  const out = useFile<InteractionsOutput>(`5-interactions/rev-${rev}/output.json`);
  const comps = useComponentsAt(rev);
  const deps = useMore(out?.relationships ?? [], 8);
  const scn = useMore(out?.scenarios ?? [], 5);
  if (out === undefined) return <Loading />;
  if (out === null) return <Section dark step="5-interactions" rev={rev} title="Bước 5 không chạy trên revision này."><span /></Section>;
  const name = new Map((comps ?? []).map((c) => [c.id, c.name]));
  const by = (s: string) => out.scenarios.filter((x) => x.status === s).length;

  return (
    <Section dark step="5-interactions" rev={rev} id={`5-interactions-${rev}`}
      title={`${out.relationships.length} dependency, ${out.scenarios.length} scenario.`}
      lead={`Bên cần phụ thuộc bên cung cấp, mỗi dependency có capability và source. Walkthrough: ${by('covered')} scenario cover đủ, ${by('partial')} một phần, ${by('not_covered')} chưa cover; còn ${out.concerns.length} concern về responsibility.`}>
      <Rows dark heading="Dependencies">
        <ul>
          {deps.shown.map((r) => (
            <li key={r.id} className="grid gap-1 border-b border-relay-line py-3 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-10">
              <span className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2.5 font-display text-body font-bold uppercase leading-snug tracking-[0.04em] text-white">
                <Lamp color={BASIS_LAMP[r.basis as keyof typeof BASIS_LAMP] ?? 'off'} className="size-2.5 self-center" label={r.basis} />
                <span>{name.get(r.from) ?? r.from}</span>
                <span className="text-lamp-yellow">→</span>
                <span>{name.get(r.to) ?? r.to}</span>
              </span>
              <span>{r.capability} <span className="font-mono text-meta text-relay-ink-2">{r.sourceRequirementIds.join(' ')}</span></span>
            </li>
          ))}
        </ul>
        {deps.more}
      </Rows>
      <div className="mt-10">
        <Rows dark heading="Scenario walkthrough">
          {scn.shown.map((s) => (
            <Row dark key={s.id} term={<span className="inline-flex items-center gap-2.5"><Lamp color={toneLamp(tone('status', s.status))} className="size-3" label={label(s.status)} />{s.name}</span>}
              sub={`${s.id} · ${s.kind} · ${label(s.status)}`}>
              <p className="line-clamp-3" title={s.walkthrough}>{s.walkthrough}</p>
              {s.uncovered && <p className="mt-2 text-lamp-yellow">Chưa cover: {s.uncovered}</p>}
            </Row>
          ))}
        </Rows>
        {scn.more}
      </div>
      {out.concerns.length > 0 && (
        <div className="mt-8">
          <Fold dark title={`${out.concerns.length} concern`}>
            <ul className="grid gap-3">
              {out.concerns.map((c) => <li key={c.id}><code className="mr-2 font-mono text-meta text-lamp-yellow">{c.id} · {label(c.kind)}</code>{c.description}</li>)}
            </ul>
          </Fold>
        </div>
      )}
    </Section>
  );
}

function Characteristics({ rev }: { rev: number }) {
  const out = useFile<CharacteristicsOutput>(`6-characteristics/rev-${rev}/output.json`);
  const comps = useComponentsAt(rev);
  const list = useMore((out?.characteristics ?? []).slice().sort((a, b) => Number(b.architectural) - Number(a.architectural)), 6);
  if (out === undefined) return <Loading />;
  if (out === null) return <Section dark step="6-characteristics" rev={rev} title="Bước 6 không chạy trên revision này."><span /></Section>;
  const name = new Map((comps ?? []).map((c) => [c.id, c.name]));
  const arch = out.characteristics.filter((c) => c.architectural).length;

  return (
    <Section dark step="6-characteristics" rev={rev} id={`6-characteristics-${rev}`}
      title={`${arch}/${out.characteristics.length} quality need ảnh hưởng ranh giới.`}
      lead={`Không phải NFR nào cũng là architectural characteristic: chỉ need làm đổi ranh giới, dependency hay phối hợp mới được tính. ${out.proposals.length} đề xuất split, bước 7 quyết định.`}>
      <Rows dark>
        {list.shown.map((c) => (
          <Row dark key={c.id} term={<span className="inline-flex items-center gap-2.5"><Lamp color={c.architectural ? 'yellow' : 'off'} className="size-3" label={c.architectural ? 'architectural' : 'không đổi ranh giới'} />{c.name}</span>}
            sub={`${c.id} · ${label(c.quality)}${c.priority ? ` · ${c.priority}` : ''}`}>
            <p>{c.goal}</p>
            {c.architectural && <p className="mt-1.5 text-meta text-relay-ink-2">{c.effect}</p>}
          </Row>
        ))}
      </Rows>
      {list.more}
      {out.proposals.map((p) => (
        <div key={p.id} className="mt-8 rounded-md border-2 border-lamp-yellow p-5">
          <p className="font-display text-subheading font-bold uppercase tracking-[0.04em] text-white">{p.id} · tách khỏi {name.get(p.componentId) ?? p.componentId}</p>
          <p className="mt-2">{p.reason}</p>
          <p className="mt-2 text-meta text-relay-ink-2">Lợi ích: {p.benefit}</p>
        </div>
      ))}
    </Section>
  );
}

function Restructure({ rev }: { rev: number }) {
  const out = useFile<RestructureOutput>(`7-restructure/rev-${rev}/output.json`);
  const before = useComponentsAt(rev);
  const changes = useMore(out?.changes ?? [], 8);
  const { detail } = useRun();
  if (out === undefined) return <Loading />;
  if (out === null) {
    return (
      <Section dark step="7-restructure" rev={rev} rawPath={null} title="Không restructure trên revision này."
        lead={`Vòng lặp dừng ở revision ${rev}: ${detail.model ? STOP_LABEL[detail.model.stopped] ?? detail.model.stopped : 'không còn issue'}. Revision này được vẽ ở bước 8.`}>
        <span />
      </Section>
    );
  }
  const name = new Map([...(before ?? []), ...out.model.components].map((c) => [c.id, c.name]));
  const answered = out.issues.length - out.openIssueIds.length;

  return (
    <Section dark step="7-restructure" rev={rev} id={`7-restructure-${rev}`}
      title={`${out.changes.length} patch: rev ${rev} → rev ${out.model.revision}.`}
      lead={`${answered}/${out.issues.length} issue từ bước 4–6 có change trả lời. LLM chỉ đề xuất; code kiểm tham chiếu, cấp ID, ghi change log. Model mới có ${out.model.components.length} component và ${out.model.relationships.length} dependency.`}>
      <Rows dark heading="Change log">
        {changes.shown.map((c) => (
          <Row dark key={c.id} term={label(c.kind)} sub={`${c.id} · trả lời ${c.issueIds.join(', ')}`}>
            <p className="font-bold text-white">{c.subjectIds.map((id) => name.get(id) ?? id).join(' · ')}</p>
            <p className="mt-1">{c.reason}</p>
          </Row>
        ))}
      </Rows>
      {changes.more}
      <div className="mt-8">
        <Fold dark title={`${out.issues.length} issue đầu vào`}>
          <ul className="grid gap-3">
            {out.issues.map((i) => (
              <li key={i.id}>
                <code className={cx('mr-2 font-mono text-meta', out.openIssueIds.includes(i.id) ? 'text-lamp-red' : 'text-lamp-yellow')}>{i.id} · {i.source}{out.openIssueIds.includes(i.id) ? ' · mở' : ''}</code>{i.text}
              </li>
            ))}
          </ul>
        </Fold>
        {(out.questions?.length ?? 0) > 0 && (
          <Fold dark title={`${out.questions!.length} câu hỏi cho BA`}>
            <ul className="grid gap-2">{out.questions!.map((q) => <li key={q.issueId}><code className="mr-2 font-mono text-meta text-lamp-yellow">{q.issueId}</code>{q.question}</li>)}</ul>
          </Fold>
        )}
      </div>
    </Section>
  );
}
