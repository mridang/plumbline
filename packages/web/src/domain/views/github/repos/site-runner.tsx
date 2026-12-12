'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { ProblemResponses } from '@/domain/modules/http';
import {
  isRunning,
  saveReport,
  ScanResults,
  ScanStatus,
  useScan,
} from '@/domain/views/scans';
import { Button } from '@/lib/ui';
import {
  MANUAL_RUN_INTERVAL_SECONDS,
  ManualRunLimit,
} from '@/domain/modules/cooldown';
import { intl } from '@/utils/intl';
import type { Scan } from '@/domain/views/scans';
import type { ReactElement, ReactNode } from 'react';
import type { IssueRef } from '@/domain/modules/issues';

const problemResponses = new ProblemResponses();
const manualRunLimit = new ManualRunLimit();

/** Whether the finished scan has been saved yet. */
type Saving =
  | { readonly kind: 'idle' }
  | { readonly kind: 'saving' }
  | { readonly kind: 'saved' }
  | { readonly kind: 'failed'; readonly message: string };

/**
 * What a site's tab is built around: the line that names the site, the page's
 * own actions and "Run checks" on the right, and under them the report. Running
 * the checks shows them as they come in the report's place, then saves the
 * report and reads the page again so it joins the site's runs; otherwise
 * `saved` (drawn by the server) is shown. A site may be run by hand once every
 * five minutes: the button says when it can be again.
 */
export function SiteRunner({
  domainId,
  host,
  checks,
  repository,
  issuesByCheck,
  lastRunAt,
  identity,
  actions,
  saved,
}: Readonly<{
  domainId: string;
  host: string;
  checks: readonly string[];
  /** When the checks were last run by hand, when they were. */
  lastRunAt?: string;
  /** `owner/name` of the repository that serves the domain, when known. */
  repository?: string;
  /** The GitHub issues that report each check, by check id. */
  issuesByCheck?: Readonly<Record<string, readonly IssueRef[]>>;
  /** The line that names the site: its address, how it stands, when it was checked. */
  identity: ReactNode;
  /** Other things to do with the site, beside Run checks. */
  actions?: ReactNode;
  /** What is shown when no run is under way: the report, drawn by the server. */
  saved?: ReactNode;
}>): ReactElement {
  const router = useRouter();
  const [saving, setSaving] = useState<Saving>({ kind: 'idle' });
  // The moment the site may be run again: after the last run the server knows
  // of, or after the one this page has just saved, whichever is later. `now`
  // moves on every second while there is a wait.
  const [savedUntil, setSavedUntil] = useState(0);
  const until = Math.max(savedUntil, manualRunLimit.nextRunAt(lastRunAt));
  const [now, setNow] = useState(() => Date.now());
  const wait = manualRunLimit.secondsLeft(until, now);
  useEffect((): (() => void) | undefined => {
    if (until <= Date.now()) {
      return undefined;
    }
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= until) {
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);
  const save = async (scan: Scan): Promise<void> => {
    setSaving({ kind: 'saving' });
    try {
      await saveReport(domainId, scan);
    } catch (error: unknown) {
      setSaving({
        kind: 'failed',
        message: problemResponses.problemText(
          error,
          'The report could not be saved.',
        ),
      });
      return;
    }
    setSaving({ kind: 'saved' });
    setSavedUntil(Date.now() + MANUAL_RUN_INTERVAL_SECONDS * 1000);
    router.refresh();
  };
  const { state, run } = useScan({
    only: checks,
    onFinished: (scan) => {
      void save(scan);
    },
  });
  const running = isRunning(state);
  const idleLabel: ReactNode =
    wait > 0 ? (
      <span suppressHydrationWarning>
        Run again in {manualRunLimit.formatCountdown(wait)}
      </span>
    ) : (
      `Run ${intl.countOf(checks.length, 'check')}`
    );
  const label: ReactNode = running ? 'Running…' : idleLabel;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">{identity}</div>
        <div className="flex flex-wrap items-center gap-2">
          <p aria-live="polite" className="text-sm text-muted">
            {saving.kind === 'saving' ? 'Saving the report…' : null}
            {saving.kind === 'saved' ? 'Report saved.' : null}
          </p>
          {actions}
          <Button
            variant="accent"
            disabled={running || checks.length === 0 || wait > 0}
            onClick={() => {
              setSaving({ kind: 'idle' });
              void run(host);
            }}
          >
            {label}
          </Button>
        </div>
      </div>
      {saving.kind === 'failed' ? (
        <p role="alert" className="text-failed">
          {saving.message}
        </p>
      ) : null}
      <ScanStatus state={state} className="empty:hidden" />
      {state.kind === 'scanning' ? (
        <ScanResults
          scan={state.scan}
          repository={repository}
          issuesByCheck={issuesByCheck}
        />
      ) : (
        saved
      )}
    </div>
  );
}
