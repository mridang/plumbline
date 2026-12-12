/**
 * @packageDocumentation
 *
 * `GET /api/previews/{id}`: the report of a preview deployment, as the check
 * run's link shows it. Made once for a commit and never changed.
 */

import { Api } from '@/lib/api';
import { CheckCatalogue } from '@/domain/modules/checks';
import { services } from '@/domain/services';

const checkCatalogue = new CheckCatalogue();

export const dynamic = 'force-dynamic';

/** A preview's id: a UUID. */
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** The API of `/api/previews/{id}`: the preview the path names. */
const previews = new Api<{ readonly id: string }>({
  auth: {
    authenticate: (_request, params) => ({ id: params['id'] ?? '' }),
  },
}).on('GET', {
  missing: 'preview',
  headers: {
    // Made once for a commit and never changed: kept by id, never by age.
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Robots-Tag': 'noindex',
  },
  handle: async ({ caller }) =>
    ID.test(caller.id)
      ? services().reports.previews.getPreviewReport(caller.id)
      : undefined,
  view: (report) => ({
    id: report.id,
    repo: report.repo,
    sha: report.sha,
    url: report.url,
    errors: report.errors,
    warnings: report.warnings,
    hints: report.hints,
    created_at: report.created_at,
    findings: report.findings.map((found) => ({
      id: found.id,
      name: checkCatalogue.findCheck(found.id)?.name ?? found.id,
      severity: found.severity,
      message: found.message,
      reference: checkCatalogue.findCheck(found.id)?.reference ?? null,
    })),
  }),
});

export const { GET } = previews.handlers();
