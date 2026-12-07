import { useState, type ReactNode } from 'react';
import { cx } from './cx';

export interface Tab { id: string; label: string; count?: number | string; content: ReactNode }

/** Switches between the record lists of one step, so only one of them is on screen. */
export function Tabs({ tabs }: { tabs: Tab[] }) {
  const [active, setActive] = useState(tabs[0]?.id);
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  return (
    // min-w-0: a wide table in a panel scrolls inside it instead of widening the page.
    <div className="min-w-0">
      <div role="tablist" className="flex flex-wrap border-b-[1.5px] border-ink">
        {tabs.map((t) => {
          const on = t.id === current?.id;
          return (
            <button key={t.id} type="button" role="tab" aria-selected={on} onClick={() => setActive(t.id)}
              className={cx('-mb-[1.5px] border-[1.5px] border-b-0 px-3.5 py-1.5 font-medium', on ? 'border-ink bg-sheet text-ink' : 'border-transparent text-ink-2 hover:text-ink')}>
              {t.label}
              {t.count !== undefined && <span className="ml-1.5 font-mono text-tag text-muted">{t.count}</span>}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" className="border-[1.5px] border-t-0 border-ink bg-sheet shadow-sheet">{current?.content}</div>
    </div>
  );
}
