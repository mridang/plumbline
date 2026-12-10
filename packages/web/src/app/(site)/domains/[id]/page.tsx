import { notFound, redirect } from 'next/navigation';
import { services } from '@/domain/services';

import { siteHref } from '@/components/repos/site-href';
import { RUNS_SHOWN } from '@/components/runs/run-history';
import { SiteView } from '@/components/repos/site-view';
import { Container } from '@/components/ui/layout';
import { PageHeading } from '@/components/ui-app/page-heading';
import { getDatabase } from '@/domain/db';
import { runAsReport } from '@/domain/reports';

import { systemClock } from '@/utils/clock';
import { getCurrentUser } from '@/domain/session';
import type { ReactElement } from 'react';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

/** The tab title of a domain's page. */
export const metadata: Metadata = { title: 'Domain' };

/**
 * The old address of a site's page. A site found in a repository now lives on
 * that repository's page, so this sends the person there (to the report they
 * asked for, if any); only a domain with no repository, added before sites
 * came from GitHub, is still shown here. Someone who is not signed in is sent
 * to sign in; a domain that is not theirs is not found.
 */
export default async function DomainPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ id: string }>;
  searchParams: Promise<{ report?: string; view?: string }>;
}>): Promise<ReactElement> {
  const { id } = await params;
  const { report: picked, view } = await searchParams;
  const user = await getCurrentUser();
  if (!user) {
    const returnTo = `/domains/${id}`;
    redirect(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`);
  }
  const db = getDatabase();
  const domain = services(db).domains.isDomainId(id)
    ? await services(db).domains.repository.getDomain(user.id, id)
    : undefined;
  if (!domain) {
    notFound();
  }
  if (domain.repo) {
    redirect(
      siteHref(domain.repo, domain.host, {
        report:
          picked && services().reports.isRunId(picked) ? picked : undefined,
      }),
    );
  }
  const [reports, runs, shown] = await Promise.all([
    services(db).reports.records.listReports(user.id, domain.id, 20),
    services(db).reports.runs.listRuns(
      user.id,
      { domainId: domain.id, host: domain.host },
      RUNS_SHOWN,
    ),
    picked && services().reports.isRunId(picked)
      ? services(db)
          .reports.runs.getRun(
            user.id,
            { domainId: domain.id, host: domain.host },
            picked,
          )
          .then((run) => (run ? runAsReport(run, domain.id) : undefined))
      : services(db).reports.records.latestReport(user.id, domain.id),
  ]);
  const page = `/domains/${domain.id}`;
  return (
    <>
      <PageHeading eyebrow="Site" title={domain.host} />
      <Container className="py-6">
        <SiteView
          domain={domain}
          runs={runs}
          issues={[]}
          shown={shown}
          reports={services(db).reports}
          view={view === 'settings' ? 'settings' : 'results'}
          hrefFor={(runId) => `${page}?report=${runId}`}
          settingsHref={`${page}?view=settings`}
          resultsHref={page}
          lastRunAt={reports[0]?.created_at}
          now={systemClock.nowMs()}
        />
      </Container>
    </>
  );
}
