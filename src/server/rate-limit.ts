// Failed sign-ins per key (an email, an IP address), in memory: after `max` failures within
// `windowMs` of the first one, the key is blocked for the rest of that window
// (docs/adr/0004-accounts-and-per-user-data.md). Restarting the server forgets everything.

export class LoginLimiter {
  private readonly failures = new Map<string, { count: number; until: number }>();

  constructor(
    private readonly max = 5,
    private readonly windowMs = 15 * 60 * 1000,
    private readonly now: () => number = Date.now,
  ) {}

  private live(key: string) {
    const entry = this.failures.get(key);
    if (entry && entry.until <= this.now()) {
      this.failures.delete(key);
      return undefined;
    }
    return entry;
  }

  /** True when any of the keys has used up its failures in the current window. */
  blocked(keys: string[]): boolean {
    return keys.some((key) => (this.live(key)?.count ?? 0) >= this.max);
  }

  fail(keys: string[]): void {
    if (this.failures.size > 10_000) for (const key of [...this.failures.keys()]) this.live(key);
    for (const key of keys) {
      const entry = this.live(key);
      if (entry) entry.count += 1;
      else this.failures.set(key, { count: 1, until: this.now() + this.windowMs });
    }
  }

  clear(key: string): void {
    this.failures.delete(key);
  }
}
