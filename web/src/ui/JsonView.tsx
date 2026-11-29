import { Button } from './Button';
import { Sheet } from './Sheet';

/** An artefact as raw JSON, with its path, size and a copy button. */
export function JsonView({ value, path }: { value: unknown; path?: string }) {
  const text = JSON.stringify(value, null, 2);
  return (
    <Sheet strip={[path ?? 'JSON', `${(text.length / 1024).toFixed(1)} KB`]}>
      <div className="flex justify-end border-b border-line px-3 py-1.5">
        <Button size="sm" variant="quiet" onClick={() => void navigator.clipboard?.writeText(text)}>Copy</Button>
      </div>
      <pre className="m-0 max-h-[60vh] overflow-auto bg-wash p-4 font-mono text-tag leading-relaxed text-ink">{text}</pre>
    </Sheet>
  );
}
