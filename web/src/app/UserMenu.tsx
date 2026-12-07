import { useEffect, useRef, useState } from 'react';
import type { User } from '../api/types';
import { Chevron, cx } from '../ui';
import { initials } from './initials';
import { WELCOME } from './routes';

// The signed-in user at the right of the header: avatar and name, and a menu with the email,
// the landing page and "Sign out".

export function Avatar({ user, className }: { user: User; className?: string }) {
  const look = cx('size-7 flex-none rounded-[2px] border-[1.5px] border-ink', className);
  if (user.avatarUrl) return <img src={user.avatarUrl} alt="" className={cx(look, 'bg-wash object-cover')} />;
  return <span aria-hidden className={cx(look, 'grid place-items-center bg-ink font-mono text-[11px] font-semibold text-white')}>{initials(user)}</span>;
}

const ITEM = 'flex w-full items-center rounded-[2px] border-0 bg-transparent px-3 py-2 text-left text-body text-ink no-underline hover:bg-hover';

export function UserMenu({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const name = user.name || user.email || 'Account';
  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}
        className="inline-flex h-control max-w-[220px] items-center gap-2 rounded-[2px] border border-transparent bg-transparent pl-0.5 pr-2 text-ink hover:bg-hover aria-expanded:bg-hover">
        <Avatar user={user} />
        <span className="hidden truncate font-medium sm:inline">{name}</span>
        <span className="sr-only sm:hidden">{name}, account menu</span>
        <Chevron up={open} />
      </button>
      {open && (
        <div className="absolute right-0 top-[calc(100%+6px)] z-30 w-[260px] rounded-[3px] border-[1.5px] border-ink bg-sheet p-1.5 shadow-sheet">
          <div className="border-b border-line px-3 pb-2.5 pt-1.5">
            <div className="truncate font-semibold">{name}</div>
            {user.email && <div className="truncate font-mono text-meta text-ink-2">{user.email}</div>}
          </div>
          <a href={`#/${WELCOME}`} className={cx(ITEM, 'mt-1.5')} onClick={() => setOpen(false)}>About the studio</a>
          <button type="button" className={ITEM} onClick={() => { setOpen(false); onSignOut(); }}>Sign out</button>
        </div>
      )}
    </div>
  );
}
