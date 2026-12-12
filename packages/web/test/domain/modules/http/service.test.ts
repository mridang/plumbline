import { describe, expect, it } from '@jest/globals';
import { OutboundFetch, ProblemResponses } from '@/domain/modules/http/service';
import { ProblemError, USER_AGENT } from '@/domain/modules/http/model';
import { recorder } from '../../../helpers/recorder';

const outboundFetch = new OutboundFetch();

describe('identifiedFetch', () => {
  it('sends the app name as the User-Agent of a plain request', async () => {
    const fetcher = recorder(async (_input: unknown, _init?: RequestInit) =>
      Response.json({}),
    );
    await outboundFetch.identifiedFetch(fetcher)(
      'https://api.github.com/repos',
      {
        headers: { Accept: 'application/json' },
      },
    );
    const sent = new Headers(fetcher.calls[0]?.[1]?.headers);
    expect(sent.get('User-Agent')).toBe(USER_AGENT);
    expect(sent.get('Accept')).toBe('application/json');
  });

  it('keeps the headers of a Request it was given', async () => {
    const fetcher = recorder(async (_input: unknown, _init?: RequestInit) =>
      Response.json({}),
    );
    const request = new Request('https://api.github.com/repos', {
      headers: { Authorization: 'Bearer t' },
    });
    await outboundFetch.identifiedFetch(fetcher, 'acme')(request);
    const sent = new Headers(fetcher.calls[0]?.[1]?.headers);
    expect(sent.get('Authorization')).toBe('Bearer t');
    expect(sent.get('User-Agent')).toBe('acme');
  });
});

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
