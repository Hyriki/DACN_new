import type { ReactNode } from 'react';
import { cx } from '../../ui';
import { useInView } from './motion';

// Rises into place the first time it scrolls into view; `delay` staggers siblings.

interface RevealProps {
  children: ReactNode;
  delay?: number;
  className?: string;
  as?: 'div' | 'li';
}

export function Reveal({ children, delay = 0, className, as = 'div' }: RevealProps) {
  const [ref, shown] = useInView<HTMLDivElement & HTMLLIElement>(0.15);
  const Tag = as;
  return (
    <Tag ref={ref} data-reveal="" data-shown={shown ? '' : undefined} style={{ transitionDelay: `${delay}ms` }} className={cx(className)}>
      {children}
    </Tag>
  );
}
