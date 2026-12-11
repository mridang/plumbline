import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { createDatabase } from '@/domain/db';

import { GET } from '@/app/badge/[owner]/[repo]/[sig]/route';
import { BadgeSigner } from '@/domain/modules/badges';

import { APP_MIGRATIONS } from '../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../helpers/db/sqlite-d1';
import { graphOf } from '../../../../../helpers/graph';

/** Matches a quoted hexadecimal entity tag. */
const QUOTED_HEX_ETAG_PATTERN = /^"[0-9a-f]+"$/u;

let restore: () => void;
let db: ReturnType<typeof createDatabase>;

beforeEach(() => {
  const made = sqliteD1(...APP_MIGRATIONS);
  db = createDatabase(made.d1);
  restore = installCloudflareContext(made.d1, { SESSION_SECRET: 'secret' });
});
afterEach(() => restore());

const get = async (repo: string, signature: string) => {
  const [owner = '', name = ''] = repo.split('/');
  return GET(new Request('https://plumbline.test/badge'), {
    params: Promise.resolve({ owner, repo: name, sig: `${signature}.svg` }),
  });
};

describe('GET /badge/{owner}/{repo}/{signature}.svg', () => {
  it('shows the score of the repository as a cached image', async () => {
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/site');
    await graphOf(db).domains.repository.markChecked(1, 'a.test', {
      counts: { errors: 1, warnings: 0, hints: 0 },
      at: 't',
    });
    const response = await get(
      'acme/site',
      await new BadgeSigner('secret').sign('acme/site'),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('image/svg+xml');
    expect(response.headers.get('cache-control')).toBe('no-cache');
    expect(response.headers.get('etag')).toMatch(QUOTED_HEX_ETAG_PATTERN);
    expect(await response.text()).toContain('85%');
  });

  it('answers 304 to a request that already has this score, and the new image once it changed', async () => {
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/site');
    const signature = await new BadgeSigner('secret').sign('acme/site');
    const first = await get('acme/site', signature);
    const tag = first.headers.get('etag') ?? '';
    const owner = 'acme';
    const name = 'site';
    const again = await GET(
      new Request('https://plumbline.test/badge', {
        headers: { 'if-none-match': tag },
      }),
      {
        params: Promise.resolve({ owner, repo: name, sig: `${signature}.svg` }),
      },
    );
    expect(again.status).toBe(304);
    await graphOf(db).domains.repository.markChecked(1, 'a.test', {
      counts: { errors: 3, warnings: 0, hints: 0 },
      at: 't',
    });
    const changed = await GET(
      new Request('https://plumbline.test/badge', {
        headers: { 'if-none-match': tag },
      }),
      {
        params: Promise.resolve({ owner, repo: name, sig: `${signature}.svg` }),
      },
    );
    expect(changed.status).toBe(200);
    expect(await changed.text()).toContain('55%');
  });

  it('says a repository with nothing checked is not checked', async () => {
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/site');
    const response = await get(
      'acme/site',
      await new BadgeSigner('secret').sign('acme/site'),
    );
    expect(await response.text()).toContain('not checked');
  });

  it('answers 404 to a signature that was not handed out', async () => {
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/site');
    const unknown = await get('acme/site', '0'.repeat(20));
    expect(unknown.status).toBe(404);
    const signature = await new BadgeSigner('secret').sign('acme/site');
    const wrongRepo = await get('acme/other', signature);
    expect(wrongRepo.status).toBe(404);
  });
});
