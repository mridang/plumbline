import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { OPTIONS, POST } from '@/app/oauth/revoke/route';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { AUTH_ENV } from '../../../helpers/session';
import { registerPublicClient } from '../../../helpers/oauth-client';

let restore: () => void;

beforeEach(() => {
  restore = installCloudflareContext(sqliteD1(...APP_MIGRATIONS).d1, AUTH_ENV);
});
afterEach(() => restore());

describe('POST /oauth/revoke', () => {
  it('is answered by the OAuth server for a token it does not know', async () => {
    const clientId = await registerPublicClient();
    const res = await POST(
      new Request('https://plumbline.apps.mrida.ng/oauth/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `token=not-a-token&client_id=${clientId}`,
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: 'invalid_request',
    });
  });
});

describe('OPTIONS /oauth/revoke', () => {
  it('answers the CORS preflight with 204', () => {
    expect(OPTIONS().status).toBe(204);
  });
});
