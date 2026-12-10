import { describe, expect, it } from '@jest/globals';

import { toolResults } from '@/lib/mcp';

describe('ToolResults', () => {
  it('writes a text result the model reads as it is', () => {
    expect(toolResults.textResult('hi')).toEqual({
      content: [{ type: 'text', text: 'hi' }],
    });
  });

  it('marks an error result as an error, with its text', () => {
    expect(toolResults.errorResult('no')).toEqual({
      content: [{ type: 'text', text: 'no' }],
      isError: true,
    });
  });

  it('carries the data alongside the text', () => {
    expect(toolResults.dataResult('Counted.', { count: 3 })).toEqual({
      content: [{ type: 'text', text: 'Counted.' }],
      structuredContent: { count: 3 },
    });
  });
});
