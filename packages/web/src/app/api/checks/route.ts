/**
 * Every check plumbline can run: public, cacheable and paged, with an optional
 * `group` filter.
 *
 *   GET /api/checks[?group=tls] → 200, a page of checks.
 */

import { z } from 'zod';
import { Model } from '@/lib/core';

import { appOrigins } from '@/lib/cloudflare';
import { Api } from '@/lib/api';
import { CHECKS, GROUPS, CheckCatalogue } from '@/domain/modules/checks';

const checkCatalogue = new CheckCatalogue();

/** The catalogue changes only with a deploy, so a shared cache may keep it a while. */
const CACHEABLE = { 'Cache-Control': 'public, max-age=300' } as const;

/** The filter a request may carry. */
class QueryModel extends Model({
  group: z
    .string()
    .refine((name) => checkCatalogue.isGroup(name), {
      message: `must be one of ${GROUPS.join(', ')}.`,
    })
    .optional(),
}) {}

/** The API of `/api/checks`: the catalogue is public, so nobody is signed in to it. */
const checks = new Api<null>({
  origin: (request) => appOrigins.of(request),
  auth: { authenticate: () => null },
}).on('GET', {
  list: true,
  headers: CACHEABLE,
  input: QueryModel.schema,
  handle: ({ input, page }) =>
    page.slice(
      input.group === undefined
        ? CHECKS
        : checkCatalogue.checksInGroup(input.group),
      (check) => ({ key: check.id, id: check.id }),
    ),
});

export const { GET } = checks.handlers();
