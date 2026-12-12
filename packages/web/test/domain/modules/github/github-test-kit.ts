import { createHmac } from 'node:crypto';

import { generateKeyPairAsync } from '../../../helpers/crypto';

const { privateKey } = await generateKeyPairAsync('rsa', {
  modulusLength: 2048,
});

/** The GitHub App's settings in the Worker environment. */
export const GITHUB_ENV = {
  GITHUB_APP_ID: '123',
  GITHUB_APP_SLUG: 'plumbline-test',
  GITHUB_CLIENT_ID: 'client-id',
  GITHUB_CLIENT_SECRET: 'client-secret',
  GITHUB_PRIVATE_KEY: privateKey
    .export({ type: 'pkcs1', format: 'pem' })
    .toString(),
  GITHUB_WEBHOOK_SECRET: 'hook-secret',
};

/** The signature GitHub would put on a delivery body. */
export function signed(
  body: string,
  secret = GITHUB_ENV.GITHUB_WEBHOOK_SECRET,
): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

/**
 * A GitHub that answers in memory. Its `fetcher` is a real `fetch` function the
 * code under test is given through the Worker settings (`fetcher`), answering by
 * the start of the address (the first matching entry wins); a request nobody
 * answers for throws.
 */
export class FakeGitHub {
  /** The addresses requested since the last {@link FakeGitHub.answers}, as `METHOD url`. */
  requested: string[] = [];

  #answers: Readonly<Record<string, () => Response>> = {};

  /** The `fetch` to hand to the code under test. */
  readonly fetcher: typeof fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    this.requested.push(`${init?.method ?? 'GET'} ${url}`);
    const key = Object.keys(this.#answers).find((prefix) =>
      url.startsWith(prefix),
    );
    if (!key) {
      throw new Error(`Unexpected request in a test: ${url}`);
    }
    return this.#answers[key]!();
  };

  /**
   * Answer the requests that follow from `answers`, forgetting the earlier ones.
   *
   * @param answers - the response for each start of an address
   * @returns the addresses requested from now on
   */
  answers(answers: Readonly<Record<string, () => Response>>): string[] {
    this.#answers = answers;
    this.requested = [];
    return this.requested;
  }
}

/** The answers of a GitHub where installation 5 of `acme` has one deployed repository. */
export const DEPLOYED_APP = {
  'https://github.com/login/oauth/access_token': () =>
    Response.json({ access_token: 'gho_1' }),
  'https://api.github.com/user/installations/5/repositories': () =>
    Response.json({
      repositories: [
        { full_name: 'acme/site', archived: false },
        { full_name: 'acme/old', archived: true },
      ],
    }),
  'https://api.github.com/user/installations': () =>
    Response.json({ installations: [{ id: 5, account: { login: 'acme' } }] }),
  'https://api.github.com/user': () =>
    Response.json({ id: 9, login: 'mridang' }),
  'https://api.github.com/app/installations/5/access_tokens': () =>
    Response.json({ token: 'ghs_1' }),
  'https://api.github.com/installation/repositories': () =>
    Response.json({
      repositories: [{ full_name: 'acme/site', default_branch: 'main' }],
    }),
  'https://api.github.com/repos/acme/site/git/trees': () =>
    Response.json({ tree: [{ path: 'wrangler.jsonc', type: 'blob' }] }),
  'https://api.github.com/repos/acme/site/contents': () =>
    new Response('{"route": "site.example.com/*"}'),
} satisfies Readonly<Record<string, () => Response>>;
