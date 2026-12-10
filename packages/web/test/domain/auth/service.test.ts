import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { services } from '@/domain/services';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { installCloudflareContext, sqliteD1 } from '../../helpers/db/sqlite-d1';
import { AUTH_ENV } from '../../helpers/session';

let restore: () => void;

beforeEach(() => {
  restore = installCloudflareContext(sqliteD1(...APP_MIGRATIONS).d1, AUTH_ENV);
});

afterEach(() => restore());

describe('cookiesOf', () => {
  it('keeps the cookies of the library’s answer and drops the body headers', () => {
    const headers = services().auth.cookiesOf(
      new Response('{}', {
        headers: {
          'set-cookie': 'a=b',
          'content-type': 'application/json',
          'content-length': '2',
        },
      }),
    );
    expect(headers.get('set-cookie')).toBe('a=b');
    expect(headers.has('content-type')).toBe(false);
    expect(headers.has('content-length')).toBe(false);
  });
});

describe('instance', () => {
  it('is built once and handed back each time', () => {
    const { auth } = services();
    expect(auth.instance).toBe(auth.instance);
  });
});
