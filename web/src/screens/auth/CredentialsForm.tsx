import { useRef, useState, type FormEvent } from 'react';
import { api } from '../../api/client';
import type { User } from '../../api/types';
import { Button } from '../../ui';
import { Field, PasswordField } from './Field';
import { missing, refusalOf, type Mode, type Refusal } from './messages';

// Email and password (and a name on sign-up), sent to /api/auth/login or /api/auth/signup.
// A 400 lands under the field the server blamed; anything else above the button.

export function CredentialsForm({ mode, onSignedIn }: { mode: Mode; onSignedIn: (user: User) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const signup = mode === 'signup';

  const errorOf = (field: Refusal['field']) => (refusal && refusal.field === field ? refusal.message : null);
  const focus = (field: Refusal['field']) => {
    if (field) form.current?.querySelector<HTMLInputElement>(`#auth-${field}`)?.focus();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const local = missing(mode, { email, password });
    if (local) {
      setRefusal(local);
      focus(local.field);
      return;
    }
    setSending(true);
    setRefusal(null);
    try {
      const body = { email: email.trim(), password };
      const { user } = signup ? await api.auth.signup(name.trim() ? { ...body, name: name.trim() } : body) : await api.auth.login(body);
      onSignedIn(user);
    } catch (err) {
      const r = refusalOf(err);
      setRefusal(r);
      focus(r.field);
      setSending(false);
    }
  };

  return (
    <form ref={form} noValidate onSubmit={submit} className="grid gap-4" aria-busy={sending}>
      {signup && (
        <Field id="auth-name" label="Name" hint="optional" autoComplete="name" value={name} onValue={setName} error={errorOf('name')} />
      )}
      <Field id="auth-email" label="Email" type="email" inputMode="email" autoComplete="email" required value={email} onValue={setEmail} error={errorOf('email')} />
      <PasswordField id="auth-password" label="Password" autoComplete={signup ? 'new-password' : 'current-password'} required
        value={password} onValue={setPassword} error={errorOf('password')} />
      {refusal && refusal.field === null && (
        <p role="alert" className="m-0 rounded-[2px] border border-bad bg-bad-soft px-3 py-2 text-bad">{refusal.message}</p>
      )}
      <Button type="submit" variant="accent" size="lg" disabled={sending} className="w-full">
        {sending ? (signup ? 'Creating account…' : 'Signing in…') : signup ? 'Create account' : 'Sign in'}
      </Button>
    </form>
  );
}
