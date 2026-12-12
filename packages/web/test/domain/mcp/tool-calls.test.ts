import { describe, expect, it } from '@jest/globals';
import { Services } from '@/domain/services';
import {
  BackendFailureError,
  InvalidToolArgumentsError,
  UnknownToolError,
} from '@/lib/mcp';

import { callTool, callToolOrExplain } from '@/domain/mcp/tool-calls';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteDatabase } from '../../helpers/db/sqlite-db';
import { double } from '../../helpers/double';
import { captureLogs } from '../../helpers/logs';
import { graphOf } from '../../helpers/graph';
import type { ToolResult } from '@/lib/mcp';
import type { User } from '@/domain/modules/identity';
import type { ToolServices } from '@/domain/mcp/tool-services';
import type { ToolContent } from '@/domain/mcp/tool-context';

const logs = captureLogs();

/** Matches invalid get domain arguments. */
const INVALID_GET_DOMAIN_ARGUMENTS =
  /^Invalid arguments for get_domain: .*`domain` is required.*The arguments are: domain \(required\)\.$/u;

/** Matches no arguments suffix. */
const NO_ARGUMENTS_SUFFIX = /This tool takes no arguments\.$/u;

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

/** Services that cannot be built, as when the database is down. */
const brokenGraph = (): Services => {
  throw new Error('D1 is down');
};

/** Services whose database cannot be opened, for the calls that never reach it. */
const brokenServices: ToolServices = { graph: brokenGraph };

describe('callTool — the request', () => {
  it.each([
    ['no name', {}],
    ['an empty name', { name: '' }],
    ['a name that is not text', { name: 7 }],
  ])('refuses %s as a malformed call', async (_label, params) => {
    await expect(callTool(USER, params, brokenServices)).rejects.toBeInstanceOf(
      InvalidToolArgumentsError,
    );
  });

  it('refuses a call with no parameters at all', async () => {
    await expect(
      callTool(USER, undefined, brokenServices),
    ).rejects.toBeInstanceOf(InvalidToolArgumentsError);
  });

  it('refuses a tool it does not have', async () => {
    await expect(
      callTool(USER, { name: 'make_coffee' }, brokenServices),
    ).rejects.toBeInstanceOf(UnknownToolError);
  });

  it.each([
    ['text', 'x'],
    ['a list', []],
    ['null', null],
  ])(
    'refuses arguments that are %s as a malformed call',
    async (_label, args) => {
      await expect(
        callTool(
          USER,
          { name: 'list_domains', arguments: args },
          brokenServices,
        ),
      ).rejects.toBeInstanceOf(InvalidToolArgumentsError);
    },
  );

  it('answers arguments that do not fit as an error the model can read', async () => {
    const result = await setup().call('get_domain', { limit: 5 });
    expect(result.isError).toBe(true);
  });

  it('says what was wrong and what the tool takes', async () => {
    const result = await setup().call('get_domain', {});
    expect(textOf(result)).toMatch(INVALID_GET_DOMAIN_ARGUMENTS);
  });

  it('says when a tool takes no arguments', async () => {
    expect(
      textOf(await setup().call('list_domains', { domain: 'example.com' })),
    ).toMatch(NO_ARGUMENTS_SUFFIX);
  });

  it('opens no database for arguments that do not fit', async () => {
    const opened: string[] = [];
    await callTool(
      USER,
      { name: 'get_domain', arguments: {} },
      {
        graph: () => {
          opened.push('opened');
          return brokenGraph();
        },
      },
    );
    expect(opened).toEqual([]);
  });

  it('opens no database to list the checks', async () => {
    const opened: string[] = [];
    await callTool(
      USER,
      { name: 'list_checks' },
      {
        graph: () => {
          opened.push('opened');
          return brokenGraph();
        },
      },
    );
    expect(opened).toEqual([]);
  });

  it('reports a database that fails as a backend failure', async () => {
    await expect(
      callTool(USER, { name: 'list_domains' }, brokenServices),
    ).rejects.toBeInstanceOf(BackendFailureError);
  });

  it('accepts a host given under its other spelling', async () => {
    const { db, call } = setup();
    await graphOf(db).domains.repository.addDomain(USER.id, 'example.com');
    const result = await call('get_domain', { host: 'example.com' });
    expect(result.isError).toBeUndefined();
  });
});

describe('callToolOrExplain', () => {
  it('explains a database failure to the assistant, as a tool error', async () => {
    const result = await callToolOrExplain(
      USER,
      { name: 'list_domains' },
      brokenServices,
    );
    expect(result).toEqual({
      isError: true,
      content: [
        {
          type: 'text',
          text: 'Something went wrong with the database, so that did not work. Try again in a minute; if it keeps failing, tell the user to open https://plumbline.apps.mrida.ng.',
        },
      ],
    });
  });

  it('keeps what failed out of the answer, and in the log', async () => {
    const result = await callToolOrExplain(
      USER,
      { name: 'list_domains' },
      brokenServices,
    );
    expect(textOf(result)).not.toContain('D1 is down');
    expect(JSON.stringify(logs.args('error'))).toContain('D1 is down');
  });

  it('still throws an unknown tool for the router to answer', async () => {
    await expect(
      callToolOrExplain(USER, { name: 'make_coffee' }, brokenServices),
    ).rejects.toBeInstanceOf(UnknownToolError);
  });

  it('passes a working call through unchanged', async () => {
    const { db } = setup();
    expect(
      await callToolOrExplain(
        USER,
        { name: 'list_domains' },
        { graph: () => new Services(db, {}) },
      ),
    ).toEqual(
      await callTool(
        USER,
        { name: 'list_domains' },
        { graph: () => new Services(db, {}) },
      ),
    );
  });
});

describe('add_domain', () => {
  it('is not a tool: domains come from the GitHub sync', async () => {
    await expect(
      setup().call('add_domain', { domain: 'example.com' }),
    ).rejects.toThrow();
  });
});
