/**
 * The saved outcome of each scan of one of the signed-in person's domains. A
 * scan runs in the person's browser, which posts the outcome here once every
 * check has run; only the newest few of each domain are kept.
 *
 *   GET  /api/domains/{id}/reports                 → 200, a page of reports.
 *   POST /api/domains/{id}/reports {url, outcomes} → 201 + Location.
 */

import { z } from 'zod';

import { appOrigins } from '@/lib/cloudflare';
import { Api } from '@/lib/api';
import { MAX_REPORT_BYTES } from '@/domain/modules/intake';
import { services } from '@/domain/services';
import type { Report } from '@/domain/modules/reports';

export const dynamic = 'force-dynamic';

/** The caller and the domain the path names. */
interface DomainContext {
  readonly uid: number;
  readonly domainId: string;
}

/** A report body, which `ReportIntake` checks against the domain's host. */
const ReportBody = z.record(z.string(), z.unknown());

/** The API of `/api/domains/{id}/reports`: a person's reports are theirs alone, so nothing here is kept by a shared cache. */
const reports = new Api<DomainContext>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request, params) => ({
      uid: await services().guards.api.liveUid(request),
      domainId: params['id'] ?? '',
    }),
  },
})
  .on('GET', {
    list: true,
    headers: { 'Cache-Control': 'private, no-cache' },
    handle: async ({ caller, page }) => {
      await services().domains.ownedDomain(caller.uid, caller.domainId);
      return services().reports.listReports(
        caller.uid,
        caller.domainId,
        page.limit,
        page.after,
      );
    },
  })
  .on('POST', {
    input: ReportBody,
    body: {
      maxBytes: MAX_REPORT_BYTES,
      notObject: 'The report must be a JSON object.',
    },
    handle: async ({ caller, input }) =>
      services().reports.submitReport(
        caller.uid,
        await services().domains.ownedDomain(caller.uid, caller.domainId),
        input,
      ),
    created: true,
    location: (report: Report) =>
      services().reports.reportPath(report.domain_id, report.id),
    view: (report: Report) => services().reports.reportResource(report),
  });

export const { GET, POST } = reports.handlers();
