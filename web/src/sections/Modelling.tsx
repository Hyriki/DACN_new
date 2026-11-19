import type { Component, MappingOutput } from '../api';
import { useFile } from '../context';
import { label } from '../meta';
import { cx, DISPLAY, Lamp, Loading, Req, StackBar, tone, toneLamp } from '../ui';
import { Fold } from './Analysis';
import { PLATE, Row, Rows, Section, useMore } from './Section';

// Steps 3-4: the first cut of components, and where every requirement landed in them.

const BASIS_LAMP = { explicit: 'green', inferred: 'yellow', unknown: 'red' } as const;

export function ComponentsSection() {
  const out = useFile<{ components: Component[] }>('3-components/output.json');
  if (out === undefined) return <Section step="3-components" title="Components"><Loading /></Section>;
  if (out === null) return <Section step="3-components" title="Components chưa chạy."><span /></Section>;
  const resp = out.components.flatMap((c) => c.responsibilities);
  const n = (b: string) => resp.filter((r) => r.basis === b).length;
  return (
    <Section step="3-components" title={`${out.components.length} component, ${resp.length} responsibility.`}
      lead={`Operation và responsibility được gom thành candidate component, mỗi component có lý do đặt ranh giới. ${n('explicit')} responsibility có nguồn trực tiếp, ${n('inferred')} là suy luận, ${n('unknown')} chưa rõ.`}>
      <BasisLegend />
      <ComponentPlates components={out.components} />
    </Section>
  );
}

export const BasisLegend = ({ dark }: { dark?: boolean }) => (
  <p className={cx('mb-5 flex flex-wrap gap-x-5 gap-y-1 text-meta', dark ? 'text-relay-ink-2' : 'text-muted')}>
    <span>Mỗi chấm là một responsibility:</span>
    <span className="inline-flex items-center gap-2"><Lamp color="green" className="size-2.5" />explicit: có trong requirement</span>
    <span className="inline-flex items-center gap-2"><Lamp color="yellow" className="size-2.5" />inferred: suy ra, không viết thẳng</span>
    <span className="inline-flex items-center gap-2"><Lamp color="red" className="size-2.5" />unknown: cần BA xác nhận</span>
  </p>
);

export function ComponentPlates({ components }: { components: Component[] }) {
  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {components.map((c) => (
        <article key={c.id} className={cx(PLATE, 'flex flex-col p-5')}>
          <div className="flex items-baseline justify-between gap-3">
            <h3 className={cx(DISPLAY, 'text-subheading')}>{c.name}</h3>
            <code className="font-mono text-meta text-enamel-2">{c.id}{c.kind === 'external_system' ? ' · external' : ''}</code>
          </div>
          <p className="mb-3 mt-2 text-meta text-enamel-2">{c.purpose}</p>
          <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-[#98a393] pt-3">
            {c.responsibilities.map((r) => <Lamp key={r.id} color={BASIS_LAMP[r.basis as keyof typeof BASIS_LAMP] ?? 'off'} className="size-2.5" label={`${r.id} · ${r.basis}`} />)}
            <span className="ml-1 font-mono text-meta text-enamel-2">{[...new Set(c.responsibilities.flatMap((r) => r.sourceRequirementIds))].join(' ')}</span>
          </div>
          <details className="pt-2">
            <summary className="cursor-pointer font-display text-meta font-bold uppercase tracking-[0.12em]">{c.responsibilities.length} responsibility</summary>
            <ul className="mt-2 grid gap-2">
              {c.responsibilities.map((r) => (
                <li key={r.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5 text-meta">
                  <Lamp color={BASIS_LAMP[r.basis as keyof typeof BASIS_LAMP] ?? 'off'} className="mt-1.5 size-2.5" label={r.basis} />
                  <span>{r.text} <span className="whitespace-nowrap font-mono text-enamel-2">{r.sourceRequirementIds.join(' ')}</span></span>
                </li>
              ))}
            </ul>
          </details>
          {c.boundaryRationale && (
            <details className="pt-1">
              <summary className="cursor-pointer font-display text-meta font-bold uppercase tracking-[0.12em]">Lý do ranh giới</summary>
              <p className="mt-1.5 text-meta text-enamel-2">{c.boundaryRationale}</p>
            </details>
          )}
        </article>
      ))}
    </div>
  );
}

export function MappingSection() {
  const m = useFile<MappingOutput>('4-mapping/output.json');
  const comps = useFile<{ components: Component[] }>('3-components/output.json');
  const gaps = (m?.mappings ?? []).filter((x) => x.status === 'partial' || x.status === 'not_covered' || x.status === 'unknown');
  const { shown, more } = useMore(gaps, 6);
  if (m === undefined) return <Section step="4-mapping" title="Mapping"><Loading /></Section>;
  if (m === null) return <Section step="4-mapping" title="Mapping chưa chạy."><span /></Section>;
  const c = m.coverage;
  const name = new Map((comps?.components ?? []).map((x) => [x.id, x.name]));

  return (
    <Section step="4-mapping" title={`${c.mapped}/${c.targets} requirement đã được map.`}
      lead="Mỗi requirement được map vào responsibility của component. Có link chưa có nghĩa là đã cover: trạng thái do LLM đánh giá, con số do code đếm.">
      <StackBar parts={[
        { label: 'covered', value: c.covered, t: 'ok' },
        { label: 'partial', value: c.partial, t: 'warn' },
        { label: 'not covered', value: c.notCovered, t: 'bad' },
        { label: 'system-wide', value: c.systemWide, t: 'info' },
        { label: 'unknown', value: c.unknown, t: 'muted' },
      ]} />
      {gaps.length > 0 && (
        <div className="mt-8">
          <Rows heading={`${gaps.length} requirement chưa cover đủ`}>
            {shown.map((x) => (
              <Row key={x.id} term={<span className="inline-flex items-center gap-2.5"><Lamp color={toneLamp(tone('status', x.status))} className="size-3" /><Req id={x.target.requirementId} index={x.target.criterionIndex} /></span>}
                sub={label(x.status)}>
                <p>{x.uncovered ?? '–'}</p>
                <p className="mt-1.5 text-meta text-muted">{x.componentIds.map((id) => name.get(id) ?? id).join(' · ')}</p>
              </Row>
            ))}
          </Rows>
          {more}
        </div>
      )}
      <div className="mt-6">
        <Fold title={`Toàn bộ ${m.mappings.length} mapping`}>
          <ul className="grid gap-2">
            {m.mappings.map((x) => (
              <li key={x.id} className="grid grid-cols-[auto_120px_minmax(0,1fr)] items-center gap-3">
                <Lamp color={toneLamp(tone('status', x.status))} className="size-2.5" label={label(x.status)} />
                <Req id={x.target.requirementId} index={x.target.criterionIndex} />
                <span className="text-meta">{x.componentIds.map((id) => name.get(id) ?? id).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </Fold>
      </div>
    </Section>
  );
}
