import { cn } from './cn';
import type { ReactElement, ReactNode } from 'react';

/** The grey of each placeholder: `bar` for text and controls, `block` for a card or photo. */
const TONES = {
  bar: 'bg-ink/10',
  block: 'bg-ink/5',
} as const;

/** The corners: `rounded` is the usual softened box, `square` has none, `circle` is round. */
const CORNERS = {
  rounded: '',
  square: '',
  circle: 'rounded-full',
} as const;

/** The rounding of a shape: a bar softens less than a block, unless the corners are set. */
function roundingOf(
  corners: keyof typeof CORNERS,
  tone: keyof typeof TONES,
): string {
  if (corners !== 'rounded') {
    return CORNERS[corners];
  }
  return tone === 'bar' ? 'rounded-control' : 'rounded-card';
}

/**
 * One grey placeholder shape that stands in for content while it loads. Give it
 * the width and height of what it stands for. It is hidden from assistive
 * technology: {@link SkeletonFrame} announces the loading.
 */
export function Skeleton({
  tone = 'bar',
  corners = 'rounded',
  className: cssClasses,
}: Readonly<{
  /** `bar` for text and controls, `block` for a card or photo (a lighter grey). */
  tone?: keyof typeof TONES;
  /** The corners: `rounded` softens them, `square` leaves them sharp, `circle` rounds the shape fully. */
  corners?: keyof typeof CORNERS;
  // eslint-disable-next-line unicorn/no-keyword-prefix -- className is the React prop name
  className?: string;
}>): ReactElement {
  const rounding = roundingOf(corners, tone);
  return (
    <span
      aria-hidden="true"
      className={cn('block', TONES[tone], rounding, cssClasses)}
    />
  );
}

/**
 * The frame around a loading placeholder: it pulses (unless the person asked for
 * less motion) and tells assistive technology the page is loading. Put one or
 * more {@link Skeleton} shapes inside it.
 */
export function SkeletonFrame({
  label = 'Loading',
  className: cssClasses,
  children,
}: Readonly<{
  /** What assistive technology announces, e.g. "Loading your recipes". */
  label?: string;
  // eslint-disable-next-line unicorn/no-keyword-prefix -- className is the React prop name
  className?: string;
  children: ReactNode;
}>): ReactElement {
  return (
    <output
      aria-busy="true"
      className={cn(
        'block animate-pulse motion-reduce:animate-none',
        cssClasses,
      )}
    >
      <span className="sr-only">{label}</span>
      {children}
    </output>
  );
}
