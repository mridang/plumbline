'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { ProblemResponses } from '@/domain/modules/http';
import { Button } from '@/lib/ui';
import { ConfirmDialog } from '@/domain/views/site';
import type { ReactElement } from 'react';

const problemResponses = new ProblemResponses();

/** Call a GitHub endpoint of this site. */
export async function callOn(
  path: string,
  method: 'POST' | 'DELETE',
  transport: typeof fetch = async (url, init) => fetch(url, init),
): Promise<void> {
  await problemResponses.ensureOk(await transport(path, { method }));
}

/** A button that calls `path` with `method`, then reloads the page to show what changed. */
function ActionButton({
  path,
  method,
  label,
  busyLabel,
  failure,
  confirm,
}: Readonly<{
  path: string;
  method: 'POST' | 'DELETE';
  label: string;
  busyLabel: string;
  failure: string;
  /** What to tell the person before going ahead; leave out to act at once. */
  confirm?: string;
}>): ReactElement {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const run = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    try {
      await callOn(path, method);
      router.refresh();
    } catch (error) {
      setProblem(problemResponses.problemText(error, failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <Button
        variant="outline"
        disabled={busy}
        onClick={() => {
          if (confirm) {
            setAsking(true);
          } else {
            void run();
          }
        }}
      >
        {busy ? busyLabel : label}
      </Button>
      {confirm ? (
        <ConfirmDialog
          open={asking}
          onOpenChange={setAsking}
          title={`${label}?`}
          description={confirm}
          confirmLabel={label}
          onConfirm={() => {
            void run();
          }}
        />
      ) : null}
      {problem ? (
        <p role="alert" className="mt-2 text-failed">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

/** "Disconnect": forgets the GitHub account, its installations and repositories. */
export function DisconnectButton(): ReactElement {
  return (
    <ActionButton
      path="/api/users/self/github"
      method="DELETE"
      label="Disconnect GitHub"
      busyLabel="Disconnecting…"
      failure="GitHub could not be disconnected."
      confirm="Your sites and reports stay."
    />
  );
}
