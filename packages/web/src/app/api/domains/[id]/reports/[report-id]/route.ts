/**
 * One saved report of a domain.
 *
 *   GET /api/domains/{id}/reports/{report-id} → 200.
 */

import { appOrigins } from '@/lib/cloudflare';
import { ApiController } from '@/lib/api';
import { services } from '@/domain/services';
import type { Report } from '@/domain/reports';

export const dynamic = 'force-dynamic';

/** The caller, the domain and the report the path names. */
interface ReportContext {
  readonly uid: number;
  readonly domainId: string;
  readonly reportId: string;
}

/** The controller of `/api/domains/{id}/reports/{report-id}`. */
const report = new ApiController<ReportContext>({
  origin: (request) => appOrigins.of(request),
  context: async (request, params) => ({
    uid: await services().auth.liveUid(request),
    domainId: params['id'] ?? '',
    reportId: params['report-id'] ?? '',
  }),
}).on({
  method: 'GET',
  headers: { 'Cache-Control': 'private, no-cache' },
  missing: 'report',
  view: (found: Report) => services().reports.reportResource(found),
  handle: async ({ ctx }) =>
    services().domains.isDomainId(ctx.domainId) &&
    services().reports.isReportId(ctx.reportId)
      ? services().reports.records.getReport(
          ctx.uid,
          ctx.domainId,
          ctx.reportId,
        )
      : undefined,
});

export const { GET } = report.handlers();
