import { is } from 'drizzle-orm';
import {
  integer,
  sqliteTable,
  SQLiteTable,
  text,
} from 'drizzle-orm/sqlite-core';
import { describe, expect, it } from '@jest/globals';
import { databases } from '@/lib/cloudflare';

import { d1Engine } from '../../../helpers/db/d1-engine';

/** A table of the test's own, so the test needs no app schema. */
const items = sqliteTable('items', {
  id: integer('id').primaryKey(),
  label: text('label').notNull(),
});
const schema = { items };
const ITEMS_TABLE =
  'CREATE TABLE items (id INTEGER PRIMARY KEY, label TEXT NOT NULL)';

describe('createDatabase', () => {
  it('wraps a D1 binding in a client that keeps the binding as $client', () => {
    const { d1 } = d1Engine();
    expect(databases.create(d1, schema).$client).toBe(d1);
  });

  it('runs typed queries against every table of the schema', async () => {
    const { d1 } = d1Engine(ITEMS_TABLE);
    const db = databases.create(d1, schema);
    const tables = Object.values(schema).filter((value) =>
      is(value, SQLiteTable),
    );
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      expect(Array.isArray(await db.select().from(table))).toBe(true);
    }
  });
});
