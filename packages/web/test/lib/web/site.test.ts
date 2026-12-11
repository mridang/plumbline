import { describe, expect, it } from '@jest/globals';

import { Site } from '@/lib/web/site';
import type { Answer, Exchange, Feature, Next } from '@/lib/web/site';
import type { ShellContext } from '@/lib/web/shell';

/** A feature that records that it ran, then answers or passes the request on. */
function step(
  name: string,
  ran: string[],
  answers: boolean,
): Feature<object, ShellContext> {
  return {
    handle: async (
      exchange,
      next: Next<object, ShellContext>,
    ): Promise<Answer> => {
      ran.push(name);
      if (answers) {
        return { response: new Response(name), timing: { edge: 'skip' } };
      }
      return next(exchange);
    },
  };
}

const ctx: ShellContext = { waitUntil: () => {} };
const app = { fetch: () => new Response('app') };
const exchange = (): Exchange<object, ShellContext> => ({
  request: new Request('https://site.test/'),
  env: {},
  ctx,
  app,
});

describe('a site', () => {
  it('lets the first feature that answers end the chain', async () => {
    const ran: string[] = [];
    const site = new Site<object, ShellContext>()
      .use(step('first', ran, false))
      .use(step('second', ran, true))
      .use(step('third', ran, true));
    const answer = await site.answer(exchange().request, {}, ctx, app);
    expect(await answer.response.text()).toBe('second');
    expect(ran).toEqual(['first', 'second']);
  });

  it('is never changed by use: the site it came from answers as before', async () => {
    const base = new Site<object, ShellContext>().use(step('kept', [], false));
    const extended = base.use(step('added', [], true));
    expect(extended).not.toBe(base);
    await expect(base.answer(exchange().request, {}, ctx, app)).rejects.toThrow(
      'no feature of the site answered the request',
    );
  });

  it('fails when no feature answers the request', async () => {
    const site = new Site<object, ShellContext>();
    await expect(site.answer(exchange().request, {}, ctx, app)).rejects.toThrow(
      'no feature of the site answered the request',
    );
  });
});
