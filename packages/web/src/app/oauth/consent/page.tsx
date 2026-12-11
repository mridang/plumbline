/**
 * @packageDocumentation
 *
 * The screen an assistant's connect request ends on: the OAuth server sends the
 * signed-in person here with the request's signed query, and they approve or
 * cancel. The decision is posted to `/oauth/decision`, which hands it back to
 * the server.
 */

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { services } from '@/domain/services';

import { CenteredCard } from '@/components/site/centered-card';
import { Eyebrow, Heading } from '@/components/ui/layout';
import { getCurrentUser } from '@/domain/session';
import { ConsentCard } from '@/app/oauth/consent/consent-card';
import type { Metadata } from 'next';
import type { ReactElement } from 'react';

export const dynamic = 'force-dynamic';

/** The tab title of the approval screen. */
export const metadata: Metadata = { title: 'Connect an app' };

/**
 * The approval screen.
 *
 * @param props - the page's search parameters
 * @returns the page
 */
export default async function ConsentPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<
    Readonly<Record<string, string | readonly string[] | undefined>>
  >;
}>): Promise<ReactElement> {
  const raw = await searchParams;
  const query = new URLSearchParams(
    Object.entries(raw).flatMap(([key, value]) =>
      typeof value === 'string' ? [[key, value]] : [],
    ),
  );
  const user = await getCurrentUser();
  if (!user) {
    const here = `/oauth/consent?${query}`;
    redirect(`/auth/login?returnTo=${encodeURIComponent(here)}`);
  }
  const clientId = query.get('client_id');
  const client = clientId
    ? await services()
        .auth.instance.api.getOAuthClientPublic({
          query: { client_id: clientId },
          headers: await headers(),
        })
        .catch(() => null)
    : null;
  if (!client) {
    return (
      <CenteredCard>
        <Eyebrow>Connect an app</Eyebrow>
        <Heading as="h1" variant="h3" className="mt-2">
          Can&apos;t connect this app
        </Heading>
        <p className="mt-3 leading-relaxed text-muted">
          The request is missing or has expired. Start again from the app.
        </p>
      </CenteredCard>
    );
  }
  return (
    <CenteredCard>
      <ConsentCard
        clientName={client.client_name ?? 'An app'}
        {...(client.client_uri ? { clientUri: client.client_uri } : {})}
        scopes={(query.get('scope') ?? '').split(' ').filter(Boolean)}
        email={user.email}
        oauthQuery={query.toString()}
      />
    </CenteredCard>
  );
}
