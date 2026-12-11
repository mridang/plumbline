import { describe, expect, it } from '@jest/globals';

import { CountTool, fixtureContext } from '../tool-fixtures';

describe('McpTool.precheck', () => {
  it('lets a call through unless a tool says otherwise', async () => {
    expect(await new CountTool().precheck(fixtureContext())).toBeUndefined();
  });
});
