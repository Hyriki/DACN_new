// One write at a time per run. The POST routes that change a run read a log of the run
// (9-review/reviews.json, the 4.5 rounds, the 4.6 decisions, the 4.7 resolutions, the 4.8 edits...),
// append to it and write it back; two requests at once would both read the same log and the
// second write would drop the first record. Each such route runs its read-append-write inside
// `run(key, ...)`, so requests on one run take turns; requests on different runs do not wait.

export class RunLocks {
  private readonly tails = new Map<string, Promise<void>>();

  /** Runs `work` once every earlier `work` of `key` has settled; its result or error is passed on. */
  async run<T>(key: string, work: () => Promise<T>): Promise<T> {
    const before = this.tails.get(key) ?? Promise.resolve();
    const result = before.then(work);
    const tail = result.then(() => undefined, () => undefined);
    this.tails.set(key, tail);
    try {
      return await result;
    } finally {
      if (this.tails.get(key) === tail) this.tails.delete(key);
    }
  }

  /** Keys with work queued or running; for tests. */
  get size(): number {
    return this.tails.size;
  }
}
