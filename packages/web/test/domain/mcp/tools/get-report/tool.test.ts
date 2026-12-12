import { describe, expect, it } from '@jest/globals';
import { Services } from '@/domain/services';

import { callTool } from '@/domain/mcp/tool-calls';

import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import { sqliteDatabase } from '../../../../helpers/db/sqlite-db';
import { double } from '../../../../helpers/double';
import { graphOf } from '../../../../helpers/graph';
import type { User } from '@/domain/modules/identity';
import type { ToolResult } from '@/lib/mcp';
import type { ToolContent } from '@/domain/mcp/tool-context';

const USER = double<User>({ id: 1 });

/** A fresh database, and a way to call a tool against it. */
function setup() {
  const { db, raw } = sqliteDatabase(...APP_MIGRATIONS);
  const call = async (
    name: string,
    args?: unknown,
    user: Readonly<User> = USER,
  ): Promise<ToolResult<ToolContent>> =>
    callTool(user, args === undefined ? { name } : { name, arguments: args }, {
      graph: () => new Services(db, {}),
    });
  return { db, raw, call };
}

/** The text of a result. */
function textOf(result: ToolResult<ToolContent>): string {
  return result.content.map((block) => block.text).join('\n');
}

/** Save a report row with a fixed id and time. */
function seedReport(
  raw: ReturnType<typeof sqliteDatabase>['raw'],
  domainId: string,
  id: string,
  createdAt: string,
  userId = USER.id,
): void {
  raw
    .prepare(
      'INSERT INTO reports (id, domain_id, user_id, url, passed, warned, failed, skipped, outcomes, created_at) VALUES (?, ?, ?, ?, 5, 1, 2, 0, ?, ?)',
    )
    .run(
      id,
      domainId,
      userId,
      'https://example.com/',
      JSON.stringify([
        {
          id: 'csp',
          status: 'failed',
          findings: [
            {
              message: 'No CSP.',
              resource: 'https://example.com/',
              level: 'error',
            },
          ],
        },
      ]),
      createdAt,
    );
}

const OLD_REPORT = '00000000-0000-4000-8000-00000000000a';
const NEW_REPORT = '00000000-0000-4000-8000-00000000000b';

/** A database with example.com scanned twice. */
async function scanned() {
  const env = setup();
  const { domain } = await graphOf(env.db).domains.repository.addDomain(
    USER.id,
    'example.com',
  );
  seedReport(env.raw, domain.id, OLD_REPORT, '2026-09-01T00:00:00.000Z');
  seedReport(env.raw, domain.id, NEW_REPORT, '2026-10-01T00:00:00.000Z');
  return { ...env, domain };
}

describe('get_report', () => {
  it('reads the newest report by default', async () => {
    const { call } = await scanned();
    const result = await call('get_report', { domain: 'example.com' });
    expect(result.structuredContent).toMatchObject({
      created_at: '2026-10-01T00:00:00.000Z',
    });
  });

  it('reads an older report by its id', async () => {
    const { call } = await scanned();
    const result = await call('get_report', {
      domain: 'example.com',
      report: OLD_REPORT,
    });
    expect(result.structuredContent).toMatchObject({
      created_at: '2026-09-01T00:00:00.000Z',
    });
  });

  it('tells the model what failed', async () => {
    const { call } = await scanned();
    expect(
      textOf(await call('get_report', { domain: 'example.com' })),
    ).toContain('- No CSP. (https://example.com/)');
  });

  it('says when the domain has not been scanned, and how to scan it', async () => {
    const { db, call } = setup();
    await graphOf(db).domains.repository.addDomain(USER.id, 'example.com');
    const result = await call('get_report', { domain: 'example.com' });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'example.com has not been scanned yet. Use scan_domain to see how to scan it.',
    );
  });

  it.each([
    ['not an id', 'latest'],
    ['the id of no report', '00000000-0000-4000-8000-0000000000ff'],
  ])('refuses a report that is %s', async (_label, report) => {
    const { call } = await scanned();
    expect(
      textOf(await call('get_report', { domain: 'example.com', report })),
    ).toBe(
      'example.com has no report with that id. Use list_reports to see them.',
    );
  });

  it('refuses a report of another of the user’s domains', async () => {
    const { db, raw, call } = await scanned();
    const { domain: other } = await graphOf(db).domains.repository.addDomain(
      USER.id,
      'example.org',
    );
    seedReport(
      raw,
      other.id,
      '00000000-0000-4000-8000-0000000000cc',
      '2026-10-02T00:00:00.000Z',
    );
    const result = await call('get_report', {
      domain: 'example.com',
      report: '00000000-0000-4000-8000-0000000000cc',
    });
    expect(result.isError).toBe(true);
  });

  it('refuses a domain the user does not have', async () => {
    const result = await setup().call('get_report', { domain: 'example.com' });
    expect(result.isError).toBe(true);
  });
});
