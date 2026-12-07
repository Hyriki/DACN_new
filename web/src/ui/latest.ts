import { useState } from 'react';

// Requests that race for one piece of state (a GET on open, a poll, an action's answer) can come
// back in any order. Each takes a ticket when it starts; an answer whose ticket is older than the
// last answer applied is dropped, so a slow old answer never overwrites a newer one.

export interface Latest {
  /** Call when a request starts; give its answer to the returned function, which applies it unless a newer answer was applied first. */
  begin: () => (apply: () => void) => boolean;
  /** Applies at once as the newest answer (an action's result): answers of requests started before it are dropped. */
  now: (apply: () => void) => void;
}

export function createLatest(): Latest {
  let issued = 0;
  let applied = 0;
  return {
    begin: () => {
      const ticket = ++issued;
      return (apply) => {
        if (ticket <= applied) return false;
        applied = ticket;
        apply();
        return true;
      };
    },
    now: (apply) => {
      applied = ++issued;
      apply();
    },
  };
}

/** One createLatest() for the life of the component. */
export function useLatest(): Latest {
  const [latest] = useState(createLatest);
  return latest;
}
