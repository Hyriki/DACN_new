import { useEffect, useReducer, useState } from 'react';
import type { User } from '../api/types';
import { AuthScreen } from '../screens/auth/AuthScreen';
import { LandingScreen } from '../screens/landing/LandingScreen';
import { Spinner } from '../ui';
import { ErrorBoundary } from './ErrorBoundary';
import { LOGIN, replaceHash, screenFor, SIGNUP } from './routes';
import { Studio } from './Studio';
import { useSession } from './useSession';

// The front door: who is signed in decides what the address shows (routes.ts screenFor). Signed
// out: the landing page, the sign-in and sign-up pages. Signed in: the studio (Studio.tsx), and
// the landing page at #/welcome. The address is read at every render, so the session and the
// address can never disagree for a frame. A screen that throws while drawing shows ErrorBoundary.tsx.

const LANDING_LINKS = { signIn: `#/${LOGIN}`, signUp: `#/${SIGNUP}`, studio: '#/' };
const AUTH_LINKS = { landing: '#/', login: `#/${LOGIN}`, signup: `#/${SIGNUP}` };

export const App = () => (
  <ErrorBoundary>
    <Front />
  </ErrorBoundary>
);

function Front() {
  const { session, error, signIn, signOut } = useSession();
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  /** True while signing out, so the studio is gone before the address changes under it. */
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    window.addEventListener('hashchange', rerender);
    return () => window.removeEventListener('hashchange', rerender);
  }, []);

  const signedIn = session.status === 'signed-in';
  const screen = screenFor(window.location.hash, signedIn);
  const ready = session.status !== 'loading' && !leaving;
  useEffect(() => {
    if (ready && screen.redirect !== null) replaceHash(screen.redirect);
  }, [ready, screen.redirect]);

  const leave = async () => {
    setLeaving(true);
    await signOut(() => {
      window.location.hash = '/';
    });
    setLeaving(false);
  };
  const enter = (user: User) => {
    // On #/login or #/signup the studio starts at #/; in place of a studio address it stays there.
    if (!screen.inPlace) window.location.hash = '/';
    signIn(user);
  };

  if (!ready || screen.redirect !== null) return <Splash />;
  if (screen.shown === 'landing') return <LandingScreen links={LANDING_LINKS} signedIn={signedIn} />;
  if (screen.shown === 'login' || screen.shown === 'signup') {
    const notice = session.status === 'signed-out' && session.expired ? 'Your session has ended. Sign in again to continue where you were.'
      : error ? `Could not reach the server (${error}).`
      : screen.inPlace ? 'Sign in to open this page.'
      : null;
    return <AuthScreen key={screen.shown} mode={screen.shown} error={screen.error} notice={notice} links={AUTH_LINKS} onSignedIn={enter} />;
  }
  if (session.status !== 'signed-in') return <Splash />;
  return <Studio key={session.user.id} user={session.user} onSignOut={() => void leave()} />;
}

const Splash = () => (
  <div className="grid h-full place-content-center p-10 text-ink-2">
    <span className="inline-flex items-center gap-2"><Spinner />Loading…</span>
  </div>
);
