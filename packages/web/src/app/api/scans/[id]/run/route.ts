/**
 * The checks of a scan, run in the scanner container.
 *
 *   POST /api/scans/{id}/run → 200, application/x-ndjson: `ready` with the
 *   page and the list of checks, a `done` line per check as it finishes, then
 *   `end`; or `unreachable` when the page did not answer.
 *
 * The Worker forwards the run to the container and streams its JSON lines back,
 * so the results appear as each check finishes.
 */

import { Api, ApiError } from '@/lib/api';
import { appOrigins } from '@/lib/cloudflare';
import { ScannerError } from '@/domain/modules/scans';
import { services } from '@/domain/services';
import type { ScanClaim } from '@/domain/modules/scans';

export const dynamic = 'force-dynamic';

/** The scan and its id, from the path. */
interface RunContext {
  readonly scan: ScanClaim;
  readonly id: string;
}

/**
 * The refusal for a scanner that cannot be reached.
 *
 * @returns the 503
 */
function notAvailable(): ApiError {
  return new ApiError(
    503,
    '/problems/not-available',
    'Scans not available',
    'The scanner is not available. Try again in a moment.',
  );
}

/** The API of `/api/scans/{id}/run`: the scan the path names must still have a token. */
const scanRun = new Api<RunContext>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (_request, params) => {
      const { scans } = services();
      if (!scans.tokensConfigured) {
        throw new ApiError(
          503,
          '/problems/not-configured',
          'Scans unavailable',
          'Scans are not set up on this server.',
        );
      }
      const scan = await scans.readToken(params['id'] ?? '');
      if (!scan) {
        throw ApiError.notFound('scan, or it has ended');
      }
      return { scan, id: params['id'] ?? '' };
    },
  },
}).on('POST', {
  handle: async ({ caller, request }) => {
    const { scans } = services();
    if (!scans.scannerAvailable) {
      throw notAvailable();
    }
    const decision = await scans.claimRun(caller.id);
    if (!decision.allowed) {
      throw ApiError.rateLimited(
        'This scan has already run its checks. Start a new scan.',
        decision.retryAfterSeconds,
      );
    }
    try {
      return await scans.runScan(caller.scan.url, request.signal);
    } catch (error) {
      if (error instanceof ScannerError) {
        throw notAvailable();
      }
      throw error;
    }
  },
});

export const { POST } = scanRun.handlers();
