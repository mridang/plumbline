import type { ReactElement, ReactNode } from 'react';

/**
 * A form field with its label above and a line of help beneath. The label points
 * at the control by `htmlFor`, so pass the same `id` you give the control. The
 * id is a prop, not generated here, so this works inside Server Components.
 */
export function Field({
  id,
  label,
  hint,
  // eslint-disable-next-line unicorn/no-keyword-prefix -- className is the React DOM prop name, fixed by the JSX API
  className,
  children,
}: Readonly<{
  /** The id of the control inside, which the label names. */
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  // eslint-disable-next-line unicorn/no-keyword-prefix -- className is the React DOM prop name, fixed by the JSX API
  className?: string;
  children: ReactNode;
}>): ReactElement {
  return (
    // eslint-disable-next-line unicorn/no-keyword-prefix -- className is the React DOM prop name, fixed by the JSX API
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      <div className="mt-1.5">{children}</div>
      {hint ? <p className="mt-1.5 text-xs text-subtle">{hint}</p> : null}
    </div>
  );
}
