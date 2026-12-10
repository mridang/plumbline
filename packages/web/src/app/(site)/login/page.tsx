import { GithubIcon, GoogleIcon } from '@/components/icons';
import { CenteredCard } from '@/components/site/centered-card';
import { buttonClass } from '@/components/ui/button';
import { Eyebrow, Heading } from '@/components/ui/layout';
import { services } from '@/domain/services';
import type { ReactElement } from 'react';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

/** The tab title of the sign-in page. */
export const metadata: Metadata = { title: 'Sign in' };

/** What the sign-in page says for each failure the callback can flag. */
const SIGN_IN_FAILURES: ReadonlyMap<string, string> = new Map([
  ['auth', 'Signing in did not go through. Please try again.'],
  ['denied', 'Signing in was cancelled.'],
  ['github', 'Signing in with GitHub is not set up here.'],
]);

/**
 * The sign-in page: GitHub first and primary, since the sites come from GitHub
 * (`/auth/github`, when the app is set up), then Google as the second way in
 * (`/auth/login`). When a sign-in did not go through, the callback sends people
 * back here with a fixed `?error=auth` flag, never anything Google said.
 * Scanning a domain needs no account; signing in is for keeping domains,
 * choosing their checks, saving reports and connecting an assistant.
 */
export default async function LoginPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<
    Readonly<Record<string, string | readonly string[] | undefined>>
  >;
}>): Promise<ReactElement> {
  const query = await searchParams;
  const error = typeof query['error'] === 'string' ? query['error'] : undefined;
  // An assistant's connect request arrives with its signed query; it is handed
  // to the sign-in so the connection carries on afterwards.
  const oauth = new URLSearchParams(
    typeof query['sig'] === 'string'
      ? Object.entries(query).flatMap(([key, value]) =>
          typeof value === 'string' ? [[key, value]] : [],
        )
      : [],
  ).toString();
  const suffix = oauth ? `?oauth_query=${encodeURIComponent(oauth)}` : '';
  return (
    <CenteredCard>
      <Eyebrow>Account</Eyebrow>
      <Heading as="h1" variant="h3" className="mt-2">
        Sign in
      </Heading>
      <p className="mt-3 leading-relaxed text-muted">
        Sign in to follow your GitHub repositories, choose which checks run for
        each site, keep their reports and connect an assistant. Scanning a page
        needs no account.
      </p>
      {error && SIGN_IN_FAILURES.has(error) ? (
        <p role="alert" className="mt-4 text-failed">
          {SIGN_IN_FAILURES.get(error)}
        </p>
      ) : null}
      {services().github.config ? (
        <>
          <a
            href={`/auth/github${suffix}`}
            className={buttonClass({
              size: 'lg',
              // eslint-disable-next-line unicorn/no-keyword-prefix -- buttonClass option name
              className: 'mt-6 w-full gap-2.5',
            })}
          >
            <GithubIcon size="md" />
            Sign in with GitHub
          </a>
          <a
            href={`/auth/login${suffix}`}
            className={buttonClass({
              size: 'lg',
              variant: 'outline',
              // eslint-disable-next-line unicorn/no-keyword-prefix -- buttonClass option name
              className: 'mt-3 w-full gap-2.5',
            })}
          >
            <GoogleIcon size="md" />
            Sign in with Google
          </a>
          <p className="mt-4 text-sm text-pretty text-muted">
            With GitHub you see the sites of the repositories you have access
            to, such as those of your organization.
          </p>
        </>
      ) : (
        <a
          href={`/auth/login${suffix}`}
          className={buttonClass({
            size: 'lg',
            // eslint-disable-next-line unicorn/no-keyword-prefix -- buttonClass option name
            className: 'mt-6 w-full gap-2.5',
          })}
        >
          <GoogleIcon size="md" />
          Sign in with Google
        </a>
      )}
    </CenteredCard>
  );
}
