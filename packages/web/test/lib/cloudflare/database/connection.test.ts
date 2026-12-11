import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { describe, expect, it } from '@jest/globals';

import { D1Connection, databases } from '@/lib/cloudflare';

import { d1Engine } from '../../../helpers/db/d1-engine';

/** A table of the test's own, so the test needs no app schema. */
const items = sqliteTable('items', {
  id: integer('id').primaryKey(),
  label: text('label').notNull(),
});
const schema = { items };
const ITEMS_TABLE =
  'CREATE TABLE items (id INTEGER PRIMARY KEY, label TEXT NOT NULL)';

describe('D1Connection.client', () => {
  it('gives the client it was made with, unchanged', () => {
    const { d1 } = d1Engine(ITEMS_TABLE);
    const client = databases.create(d1, schema);
    expect(new D1Connection(client).client()).toBe(client);
  });

  it('gives a client that queries the binding it was made over', () => {
    const { d1 } = d1Engine(ITEMS_TABLE);
    const connection = new D1Connection(databases.create(d1, schema));
    expect(connection.client().$client).toBe(d1);
  });
});
