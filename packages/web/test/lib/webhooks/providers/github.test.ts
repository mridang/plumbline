import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { GitHubProvider } from '@/lib/webhooks/providers/github';
import { githubSignature } from '../../../helpers/github-signature';

const SECRET = 'whsec-test';
const BODY = '{"ref":"main"}';

/**
 * A delivery with the GitHub headers set.
 *
 * @param signature - the signature header, or nothing to send none
 * @returns the request
 */
function delivery(signature?: string): Request {
  const headers = new Headers({
    'x-github-event': 'push',
    'x-github-delivery': 'd-1',
  });
  if (signature !== undefined) {
    headers.set('x-hub-signature-256', signature);
  }
  return new Request('https://app.example/hook', {
    method: 'POST',
    headers,
    body: BODY,
  });
}

describe('GitHubProvider.authenticate', () => {
  it('returns the event, the delivery id and the body of a genuine delivery', async () => {
    const provider = new GitHubProvider(() => SECRET, { push: z.object({}) });
    const verified = await provider.authenticate(
      delivery(await githubSignature(SECRET, BODY)),
    );
    expect(verified).toEqual({ event: 'push', deliveryId: 'd-1', body: BODY });
  });

  it('answers 503 when the secret is not set', async () => {
    const provider = new GitHubProvider(() => undefined, {});
    await expect(provider.authenticate(delivery())).rejects.toMatchObject({
      status: 503,
    });
  });

  it('reads the secret for each delivery, so a changed setting applies at once', async () => {
    const settings = new Map<string, string>();
    const provider = new GitHubProvider(() => settings.get('secret'), {});
    await expect(provider.authenticate(delivery())).rejects.toMatchObject({
      status: 503,
    });
    settings.set('secret', SECRET);
    const verified = await provider.authenticate(
      delivery(await githubSignature(SECRET, BODY)),
    );
    expect(verified.event).toBe('push');
  });

  it('answers 401 for a delivery with no signature', async () => {
    const provider = new GitHubProvider(() => SECRET, {});
    await expect(provider.authenticate(delivery())).rejects.toMatchObject({
      status: 401,
    });
  });
});
