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

describe('list_repositories', () => {
  it('says where to start when there is nothing to show', async () => {
    expect(textOf(await setup().call('list_repositories'))).toContain(
      'No repositories yet.',
    );
  });

  it('lists the sites of the user by repository, and those of repositories they can see', async () => {
    const { db, call } = setup();
    await graphOf(db).domains.repository.addDomain(USER.id, 'mine.example');
    await graphOf(db).domains.repository.addDomain(
      USER.id,
      'own.example',
      'acme/own',
    );
    await graphOf(db).domains.repository.addDomain(
      2,
      'shared.example',
      'acme/shared',
    );
    await graphOf(db).domains.repository.addDomain(
      2,
      'hidden.example',
      'acme/hidden',
    );
    await graphOf(db).repositories.access.replaceAccess(USER.id, [
      'acme/shared',
    ]);
    expect(textOf(await call('list_repositories'))).toBe(
      [
        'acme/own:',
        '  own.example: unchecked (0 errors, 0 warnings, 0 hints)',
        'acme/shared:',
        '  shared.example: unchecked (0 errors, 0 warnings, 0 hints)',
        'Added by hand:',
        '  mine.example: unchecked (0 errors, 0 warnings, 0 hints)',
      ].join('\n'),
    );
  });

  it('takes no arguments and changes nothing', async () => {
    const { call } = setup();
    const result = await call('list_repositories');
    expect(result.isError).not.toBe(true);
  });
});
