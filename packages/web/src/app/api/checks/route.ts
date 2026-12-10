/**
 * Every check plumbline can run: public, cacheable and paged, with an optional
 * `group` filter.
 *
 *   GET /api/checks[?group=tls] → 200, a page of checks.
 */

import { z } from 'zod';

import { appOrigins } from '@/lib/cloudflare';
import { ApiController } from '@/lib/api';
import { CHECKS, GROUPS, isGroup, checksInGroup } from '@/domain/checks';

/** The catalogue changes only with a deploy, so a shared cache may keep it a while. */
const CACHEABLE = { 'Cache-Control': 'public, max-age=300' } as const;

/** The filter a request may carry. */
const QuerySchema = z.object({
  group: z
    .string()
    .refine(isGroup, { message: `must be one of ${GROUPS.join(', ')}.` })
    .optional(),
});

/** The controller of `/api/checks`. */
const checks = new ApiController({
  origin: (request) => appOrigins.of(request),
}).on({
  method: 'GET',
  list: true,
  headers: CACHEABLE,
  query: QuerySchema,
  handle: ({ query, page }) =>
    page.slice(
      query.group === undefined ? CHECKS : checksInGroup(query.group),
      (check) => ({ key: check.id, id: check.id }),
    ),
});

export const { GET } = checks.handlers();
