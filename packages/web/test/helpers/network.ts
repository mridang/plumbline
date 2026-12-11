import { afterEach, beforeEach } from '@jest/globals';
import { MockAgent, getGlobalDispatcher, setGlobalDispatcher } from 'undici';
import type { Dispatcher } from 'undici';

/** The DNS-over-HTTPS resolver the checks ask for names. */
const RESOLVER = 'https://cloudflare-dns.com';

/**
 * Keep a test off the internet: for each test, Node's own `fetch` is given an
 * agent that answers the DNS-over-HTTPS resolver with "no such name" and
 * refuses every other connection. Call it once at the top of a test file or
 * `describe`.
 */
export function withoutInternet(): void {
  let previous: Dispatcher | undefined;
  let agent: MockAgent | undefined;
  beforeEach(() => {
    previous = getGlobalDispatcher();
    agent = new MockAgent();
    agent.disableNetConnect();
    agent
      .get(RESOLVER)
      .intercept({ path: () => true })
      .reply(
        200,
        { Status: 3, Answer: [] },
        {
          headers: { 'content-type': 'application/dns-json' },
        },
      )
      .persist();
    setGlobalDispatcher(agent);
  });
  afterEach(async () => {
    if (previous) {
      setGlobalDispatcher(previous);
    }
    await agent?.close();
  });
}
