import type { RoundView, StoreDuty, UserInterface } from '../../api/types';
import { fmtTime } from '../../pipeline/format';
import { Button, cx, FindingList, Sheet } from '../../ui';
import { ActionNote } from './ActionNote';
import type { QuantumActions } from './useQuantum';

interface Props { round: RoundView; current: boolean; names: Map<string, string>; q: QuantumActions }

const KIND: Record<UserInterface['kind'], string> = {
  web: 'Web app', mobile: 'Mobile app', admin: 'Admin console', public_api: 'Public API', cli: 'CLI', device: 'Device', other: 'Other', unknown: 'Unknown kind',
};
const BASIS: Record<UserInterface['basis'], string> = { explicit: 'explicit', inferred: 'inferred', unknown: 'basis not known' };
const iso = (label: string) => label.split(' · ')[0]!;

/** Whether the interface could be split off: yes, no (SYNC calls to cut), or not known (no call, or calls of UNKNOWN mode). */
function separability(ui: UserInterface): { text: string; tone: string } {
  if (ui.separable === true) return { text: 'Could be its own quantum: no SYNC call to cut.', tone: 'text-ink-2' };
  if (ui.separable === false) return { text: `Splitting it off cuts ${ui.syncCalls} SYNC call${ui.syncCalls === 1 ? '' : 's'}.`, tone: 'text-wait' };
  const unknown = ui.calls.filter((c) => c.mode === 'UNKNOWN').length;
  const why = ui.calls.length === 0 ? 'no call to a component is known' : `${unknown} call${unknown === 1 ? '' : 's'} of UNKNOWN mode`;
  return { text: `Not known whether it could be its own quantum: ${why}.`, tone: 'text-muted' };
}

/**
 * User interfaces and data stores, described by one LLM call per round: each interface with its kind, actors,
 * what it manages and the components it calls; each store with what it holds and who owns, writes and reads it.
 * Code adds which characteristics an interface touches and whether it could be its own quantum without cutting a
 * SYNC call (not known when it has no call or a call of UNKNOWN mode). Information for the reviewer only: no cost
 * or candidate changes.
 */
export function SurfacesPanel({ round, current, names, q }: Props) {
  const s = round.surfaces;
  const name = (id: string) => names.get(id) ?? id;
  return (
    <Sheet strip={['User interfaces and data stores', s ? `${s.record.interfaces.length} UIs · ${s.record.stores.length} stores · ${fmtTime(s.at) ?? ''}` : 'not asked']}>
      <div className="grid gap-2.5 px-3.5 py-3 text-meta">
        {!s && current && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={q.locked} onClick={() => void q.surfaces()}>Ask the LLM for UIs and stores</Button>
            <span className="text-muted">Once per round. Lists web, mobile, admin and API interfaces, and what each store manages.</span>
          </div>
        )}
        {!s && !current && <p className="m-0 text-muted">The LLM was not asked for interfaces and stores in this round.</p>}
        <ActionNote q={q} action="surfaces" slow="10–40 s" />
        {s && <ul className="m-0 grid list-none gap-2 p-0">{s.record.interfaces.map((ui) => <InterfaceItem key={ui.id} ui={ui} name={name} />)}</ul>}
        {s && s.record.interfaces.length === 0 && <p className="m-0 text-muted">The LLM described no user interface.</p>}
        {s && s.record.stores.length > 0 && (
          <ul className="m-0 grid list-none gap-2 border-t border-line-2 p-0 pt-2.5">{s.record.stores.map((st) => <StoreItem key={st.storeId} store={st} name={name} />)}</ul>
        )}
        {s && s.record.undescribedStores.length > 0 && <p className="m-0 text-wait">⚠ Not described: {s.record.undescribedStores.join(', ')}</p>}
        {s && s.findings.length > 0 && (
          <details>
            <summary className="cursor-pointer text-ink-2">Dropped or corrected ({s.findings.length})</summary>
            <FindingList findings={s.findings} />
          </details>
        )}
      </div>
    </Sheet>
  );
}

function InterfaceItem({ ui, name }: { ui: UserInterface; name: (id: string) => string }) {
  const isos = [...new Set(ui.characteristics.map(iso))];
  const split = separability(ui);
  return (
    <li className={cx('grid gap-0.5 border-l-2 pl-2', ui.basis === 'explicit' ? 'border-ink' : ui.basis === 'inferred' ? 'border-line' : 'border-dashed border-line')}>
      <span>
        <code className="font-mono text-tag text-muted">{ui.id}</code> <b>{ui.name}</b>
        <span className="text-ink-2"> · {KIND[ui.kind]} · {BASIS[ui.basis]}{ui.actors.length > 0 && ` · for ${ui.actors.join(', ')}`}</span>
      </span>
      {ui.purpose && <span>{ui.purpose}</span>}
      {ui.manages.length > 0 && <span className="text-ink-2">Manages: {ui.manages.join('; ')}</span>}
      <span className="text-ink-2">Calls: {ui.calls.map((c) => `${name(c.componentId)} (${c.mode})`).join(', ') || 'none'}</span>
      <span className={split.tone}>{split.text} Touches: {isos.join(', ') || 'no characteristic'}</span>
      {ui.evidenceIds.length > 0 && <span className="font-mono text-tag text-muted">[{ui.evidenceIds.join(', ')}]</span>}
    </li>
  );
}

function StoreItem({ store, name }: { store: StoreDuty; name: (id: string) => string }) {
  return (
    <li className="grid gap-0.5 border-l-2 border-line pl-2">
      <span>
        <code className="font-mono text-tag text-muted">{store.storeId}</code> <b>{store.name}</b>
        <span className="text-ink-2"> · {store.ownerComponentId ? `owner ${name(store.ownerComponentId)}` : 'owner not known'}</span>
      </span>
      {store.manages && <span>{store.manages}</span>}
      {store.entities.length > 0 && <span className="text-ink-2">Entities: {store.entities.join(', ')}</span>}
      <span className="text-ink-2">Writes: {store.writerIds.map(name).join(', ') || 'none'} · Reads: {store.readerIds.map(name).join(', ') || 'none'}</span>
      {store.issues.map((i) => <span key={i} className="text-wait">⚠ {i}</span>)}
    </li>
  );
}
