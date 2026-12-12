/**
 * One saved report of a domain.
 *
 *   GET /api/domains/{id}/reports/{report-id} → 200.
 */

import { appOrigins } from '@/lib/cloudflare';
import { Api } from '@/lib/api';
import { services } from '@/domain/services';
import type { Report } from '@/domain/modules/reports';

export const dynamic = 'force-dynamic';

/** The caller, the domain and the report the path names. */
interface ReportContext {
  readonly uid: number;
  readonly domainId: string;
  readonly reportId: string;
}

/** The API of `/api/domains/{id}/reports/{report-id}`. */
const report = new Api<ReportContext>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request, params) => ({
      uid: await services().guards.api.liveUid(request),
      domainId: params['id'] ?? '',
      reportId: params['report-id'] ?? '',
    }),
  },
}).on('GET', {
  headers: { 'Cache-Control': 'private, no-cache' },
  missing: 'report',
  handle: async ({ caller }) =>
    services().domains.isDomainId(caller.domainId) &&
    services().reports.isReportId(caller.reportId)
      ? services().reports.records.getReport(
          caller.uid,
          caller.domainId,
          caller.reportId,
        )
      : undefined,
  view: (found: Report) => services().reports.reportResource(found),
});

export const { GET } = report.handlers();
