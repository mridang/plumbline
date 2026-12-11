import { describe, expect, it } from '@jest/globals';

import { D1Connection, databases } from '@/lib/cloudflare';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

const schema = await import('@/domain/db/schema');

describe('D1Connection.client', () => {
  it('gives the client it was made with, unchanged', () => {
    const { d1 } = sqliteD1(...APP_MIGRATIONS);
    const client = databases.create(d1, schema);
    expect(new D1Connection(client).client()).toBe(client);
  });

  it('gives a client that queries the binding it was made over', () => {
    const { d1 } = sqliteD1(...APP_MIGRATIONS);
    const connection = new D1Connection(databases.create(d1, schema));
    expect(connection.client().$client).toBe(d1);
  });
});
