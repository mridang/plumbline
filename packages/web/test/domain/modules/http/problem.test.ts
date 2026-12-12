import { describe, expect, it } from '@jest/globals';

import { ProblemError, ProblemResponses } from '@/domain/modules/http/problem';

const problemResponses = new ProblemResponses();

const refusal = (body: unknown, status = 409) =>
  Response.json(body, { status });

describe('problemMessage', () => {
  it('prefers the detail, then the title, and adds field messages', async () => {
    expect(
      await problemResponses.problemMessage(
        refusal({ title: 'T', detail: 'D' }),
      ),
    ).toBe('D');
    expect(await problemResponses.problemMessage(refusal({ title: 'T' }))).toBe(
      'T',
    );
    expect(
      await problemResponses.problemMessage(
        refusal({ detail: 'Bad.', errors: ['a.', 'b.'] }),
      ),
    ).toBe('Bad. a. b.');
  });

  it('falls back to the status for a body that is not a problem', async () => {
    expect(
      await problemResponses.problemMessage(
        new Response('<html>', { status: 502 }),
      ),
    ).toBe('Request failed (502).');
  });
});

describe('problemText', () => {
  it('shows the API’s own words when it refused', async () => {
    const error = await problemResponses.problemError(
      refusal({ detail: 'Connect Drive first.' }),
    );
    expect(error).toBeInstanceOf(ProblemError);
    expect(problemResponses.problemText(error, 'Could not save.')).toBe(
      'Connect Drive first.',
    );
  });

  it('shows the fallback for anything else, such as a network failure', () => {
    expect(
      problemResponses.problemText(
        new TypeError('Failed to fetch'),
        'Could not save.',
      ),
    ).toBe('Could not save.');
    expect(problemResponses.problemText('boom', 'Could not save.')).toBe(
      'Could not save.',
    );
  });
});
