/**
 * The scans. A scan runs every check on the server, in the scanner container;
 * the Worker starts it.
 *
 *   POST /api/scans {url} → 201 + Location {id, url, expires_at}.
 *
 * Starting a scan checks the address, puts it in its canonical form, makes sure
 * the page was not scanned in the last five minutes (429 with `Retry-After`
 * when it was) and signs an id for it; nothing else is stored. A run must name
 * a live scan id, so the container only scans addresses the Worker checked, and
 * only until the id ends.
 */

import { Api, ApiError } from '@/lib/api';
import { appOrigins } from '@/lib/cloudflare';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The largest request body taken; an address and a few headers fit easily. */
const MAX_BODY_BYTES = 4096;

/** The API of `/api/scans`: a scan is started by anyone, so nobody is signed in to it. */
const scanStart = new Api<null>({
  origin: (request) => appOrigins.of(request),
  auth: { authenticate: () => null },
}).on('POST', {
  input: (body) => {
    const parsed = services().targets.parseRequest(body);
    if (!parsed.ok) {
      throw ApiError.badRequest(parsed.message, [...parsed.errors]);
    }
    return parsed;
  },
  body: {
    maxBytes: MAX_BODY_BYTES,
    notObject: 'The scan must be a JSON object.',
  },
  handle: async ({ input: url }) => {
    const { cooldown, tokens } = services();
    if (!tokens.configured) {
      throw new ApiError(
        503,
        '/problems/not-configured',
        'Scans unavailable',
        'Scans are not set up on this server.',
      );
    }
    const decision = await cooldown.claimScan(url.href);
    if (!decision.allowed) {
      throw ApiError.rateLimited(
        cooldown.cooldownMessage(url.href, decision.retryAfterSeconds),
        decision.retryAfterSeconds,
      );
    }
    return tokens.issue(url.href);
  },
  created: true,
  location: ({ id }) => `/api/scans/${id}`,
  view: (issued) => services().tokens.resource(issued),
});

export const { POST } = scanStart.handlers();
