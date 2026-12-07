import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from 'react';
import { cx } from './cx';

// The one button of the UI, as a <button> or as a link that looks like it.

type Variant = 'accent' | 'ink' | 'outline' | 'quiet';
type Size = 'sm' | 'md' | 'lg';

const VARIANT: Record<Variant, string> = {
  accent: 'border-accent bg-accent text-white hover:brightness-110',
  ink: 'border-ink bg-ink text-white hover:bg-ink-2',
  outline: 'border-ink bg-sheet text-ink hover:bg-hover',
  quiet: 'border-line bg-sheet text-ink hover:border-ink hover:bg-hover',
};
const SIZE: Record<Size, string> = {
  sm: 'h-control px-2.5 text-meta',
  md: 'h-[38px] px-4 text-body',
  lg: 'h-[42px] px-[18px] text-body',
};
const BASE = cx(
  'inline-flex flex-none items-center justify-center gap-2 whitespace-nowrap rounded-[2px] border-[1.5px]',
  'font-semibold no-underline transition-[filter,background-color,border-color]',
);
const look = (variant: Variant, size: Size, className?: string) => cx(BASE, SIZE[size], VARIANT[variant], className);

interface Look { variant?: Variant; size?: Size }

export function Button({ variant = 'outline', size = 'md', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & Look) {
  return <button type="button" {...rest} className={look(variant, size, className)} />;
}

export function LinkButton({ variant = 'outline', size = 'md', className, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & Look) {
  return <a {...rest} className={look(variant, size, className)} />;
}
