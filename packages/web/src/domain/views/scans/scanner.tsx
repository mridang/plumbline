'use client';

import { useEffect, useRef, useState } from 'react';

import { Button } from '@/lib/ui';
import { ProblemResponses } from '@/domain/modules/http';
import { Latch, runScan } from './session';

import { ScanResults } from './scan-results';
import type { ReactElement, SubmitEvent } from 'react';
import type { Scan } from './scan-results';

const problemResponses = new ProblemResponses();

/** A value that the callbacks of a running scan set, read once it has run. */
class Slot<T> {
  #value: T | undefined;

  set(value: T): void {
    this.#value = value;
  }

  get(): T | undefined {
    return this.#value;
  }
}

/** Where the scan is. */
export type ScanState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'starting'; readonly domain: string }
  | { readonly kind: 'scanning'; readonly scan: Scan }
  | { readonly kind: 'error'; readonly message: string };

/** What a page asks of a scan besides the domain. */
export interface ScanRequest {
  /** Run only these checks (every check when left out). */
  readonly only?: readonly string[];
  /** Told once every check has run, with the finished scan. */
  readonly onFinished?: (scan: Scan) => void;
}

/** What a page gets from {@link useScan}: the state to draw and the way to start a scan. */
export interface ScanRun {
  readonly state: ScanState;
  readonly run: (domain: string) => Promise<void>;
}

/**
 * Run scans from a page: the state to draw, and a function that starts one.
 * Outcomes are shown as they arrive; once every check has run the finished
 * scan is handed to `onFinished` (to save it, say).
 */
export function useScan({ only, onFinished }: ScanRequest = {}): ScanRun {
  const [state, setState] = useState<ScanState>({ kind: 'idle' });

  const run = async (value: string): Promise<void> => {
    const trimmed = value.trim();
    if (trimmed === '') {
      return;
    }
    setState({ kind: 'starting', domain: trimmed });
    const startedAt = Date.now();
    const current = new Slot<Scan>();
    const show = (scan: Scan): void => {
      current.set(scan);
      setState({ kind: 'scanning', scan });
    };
    try {
      await runScan(
        trimmed,
        {
          onStart: ({ finalUrl, status, hints }) =>
            show({
              finalUrl,
              status,
              total: hints.length,
              hints: [],
              startedAt,
            }),
          onOutcome: (outcome) => {
            const latest = current.get();
            if (latest) {
              show({ ...latest, hints: [...latest.hints, outcome] });
            }
          },
        },
        only === undefined ? {} : { only },
      );
      const latest = current.get();
      if (latest) {
        const finished: Scan = { ...latest, finishedAt: Date.now() };
        show(finished);
        onFinished?.(finished);
      }
    } catch (error) {
      setState({
        kind: 'error',
        message: problemResponses.problemText(
          error,
          'Could not reach the scanner. Check your connection.',
        ),
      });
    }
  };
  return { state, run };
}

/** Whether a scan is starting or still has checks to run. */
export function isRunning(state: ScanState): boolean {
  return (
    state.kind === 'starting' ||
    (state.kind === 'scanning' && state.scan.finishedAt === undefined)
  );
}

/** What is said while a scan starts, or why it could not. */
export function ScanStatus({
  state,
  className: cssClasses = 'mt-8',
}: Readonly<{
  state: ScanState;
  /** The space around it, where it sits on the page. */
  // eslint-disable-next-line unicorn/no-keyword-prefix -- React prop name
  className?: string;
}>): ReactElement {
  return (
    <div aria-live="polite" className={cssClasses}>
      {state.kind === 'starting' ? (
        <p className="text-muted">
          Fetching{' '}
          <span className="font-semibold text-ink">{state.domain}</span>…
        </p>
      ) : null}
      {state.kind === 'error' ? (
        <p
          role="alert"
          className="rounded-card border border-failed/30 bg-failed/5 px-4 py-3 text-failed"
        >
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

/** The box to type a domain into, and what the scan found. */
export function Scanner({
  className: cssClasses = 'mt-10',
}: Readonly<{
  /** The space above it, where it sits on the page. */
  // eslint-disable-next-line unicorn/no-keyword-prefix -- React prop name
  className?: string;
}> = {}): ReactElement {
  const { state, run } = useScan();
  const input = useRef<HTMLInputElement>(null);
  const started = useRef(new Latch());

  const scan = async (value: string): Promise<void> => {
    if (value.trim() !== '') {
      const url = new URL(globalThis.location.href);
      url.searchParams.set('domain', value.trim());
      globalThis.history.replaceState(null, '', url);
    }
    await run(value);
  };

  useEffect(() => {
    if (started.current.isSet()) {
      return;
    }
    started.current.set();
    const given = new URLSearchParams(globalThis.location.search).get('domain');
    if (given && input.current) {
      // eslint-disable-next-line functional/immutable-data -- sets the value of the form field itself
      input.current.value = given;
      input.current.form?.requestSubmit();
    }
  }, []);

  const onSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void scan(input.current?.value ?? '');
  };

  const running = isRunning(state);
  return (
    <div className={cssClasses}>
      <form
        onSubmit={onSubmit}
        className="flex flex-col gap-3 sm:flex-row"
        role="search"
      >
        <label htmlFor="domain" className="sr-only">
          Domain or URL
        </label>
        <input
          id="domain"
          aria-label="Domain or URL"
          name="domain"
          type="text"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="example.com"
          ref={input}
          className="focus-ring-flush h-12 w-full rounded-control border border-field bg-surface px-4 text-base sm:flex-1"
          required
        />
        <Button type="submit" size="lg" variant="accent" disabled={running}>
          {running ? 'Scanning…' : 'Scan'}
        </Button>
      </form>
      <ScanStatus state={state} />
      {state.kind === 'scanning' ? <ScanResults scan={state.scan} /> : null}
    </div>
  );
}
