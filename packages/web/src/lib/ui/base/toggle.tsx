import { cn } from './cn';
import type { ComponentProps, ReactElement, ReactNode } from 'react';

/**
 * An on/off switch: a tick box drawn as a sliding knob, for a setting that takes
 * effect at once. It is still a checkbox to a screen reader (with the switch
 * role), so forms and keyboards treat it as one.
 */
export function Toggle({
  label,
  description,
  // eslint-disable-next-line unicorn/no-keyword-prefix -- className is the React DOM prop name, fixed by the JSX API
  className,
  ...props
}: Readonly<
  {
    label: ReactNode;
    description?: ReactNode;
    // eslint-disable-next-line unicorn/no-keyword-prefix -- className is the React DOM prop name, fixed by the JSX API
    className?: string;
  } & Omit<ComponentProps<'input'>, 'type' | 'className' | 'role'>
>): ReactElement {
  return (
    <label className={cn('flex items-start justify-between gap-4', className)}>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-xs text-subtle">
            {description}
          </span>
        ) : null}
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input
          type="checkbox"
          role="switch"
          className="peer focus-ring h-5 w-9 appearance-none rounded-full bg-ink/20 transition-colors checked:bg-accent hover:bg-ink/30 checked:hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50"
          {...props}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0.5 left-0.5 size-4 rounded-full bg-surface shadow-xs transition-transform peer-checked:translate-x-4"
        />
      </span>
    </label>
  );
}
