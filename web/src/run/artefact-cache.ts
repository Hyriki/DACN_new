// The artefacts of one run, loaded once per path. A load that fails leaves the cache, so the next
// screen that asks for the path tries again instead of getting the old failure.

export function cachedLoader<T>(fetch: (path: string) => Promise<T>): (path: string) => Promise<T> {
  const cache = new Map<string, Promise<T>>();
  return (path) => {
    const hit = cache.get(path);
    if (hit) return hit;
    const loading = fetch(path);
    cache.set(path, loading);
    loading.catch(() => {
      if (cache.get(path) === loading) cache.delete(path);
    });
    return loading;
  };
}
