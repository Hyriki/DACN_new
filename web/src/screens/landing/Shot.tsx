// A screenshot framed like a figure on a drawing: an ink strip with its title, then the picture.
// The pictures are web/public/screens/*.png, 1440 × 820.

interface ShotProps {
  title: string;
  src: string;
  alt: string;
  /** The first picture loads at once; the others when they come near. */
  eager?: boolean;
}

export function Shot({ title, src, alt, eager }: ShotProps) {
  return (
    <figure className="m-0 min-w-0 overflow-hidden rounded-[3px] border-[1.5px] border-ink bg-sheet shadow-[8px_8px_0_var(--color-shade)]">
      <figcaption className="flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap bg-ink px-4 py-2 font-mono text-tag uppercase tracking-[0.08em] text-white">
        <span aria-hidden className="flex gap-1.5"><i className="size-2 rounded-full bg-white/35" /><i className="size-2 rounded-full bg-white/35" /><i className="size-2 rounded-full bg-white/35" /></span>
        <span className="ml-2 min-w-0 truncate">{title}</span>
      </figcaption>
      <img src={src} alt={alt} width={1440} height={820} loading={eager ? 'eager' : 'lazy'} decoding="async" className="block h-auto w-full" />
    </figure>
  );
}
