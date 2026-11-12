import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Record-replay: a successful response is stored under a hash of everything
// that determines it, so code after the LLM can be tested without calling it.

export const DEFAULT_CACHE_DIR = '.cache/llm';

export interface CacheEntry {
  key: string;
  step: string;
  name: string;
  model: string;
  createdAt: string;
  status: number;
  /** Provider response body, verbatim. */
  body: string;
  ms: number;
}

/** sha256 over the JSON of `parts`; callers pass model, messages, schema, parameters and sample. */
export function cacheKey(parts: unknown): string {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

export function readCache(dir: string, key: string): CacheEntry | null {
  try {
    const entry = JSON.parse(readFileSync(join(dir, `${key}.json`), 'utf8')) as CacheEntry;
    return entry.key === key && typeof entry.body === 'string' ? entry : null;
  } catch {
    return null;
  }
}

export function writeCache(dir: string, entry: CacheEntry): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${entry.key}.json`), JSON.stringify(entry, null, 2) + '\n');
}
