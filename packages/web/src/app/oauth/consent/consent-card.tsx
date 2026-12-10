import { CheckIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Callout } from '@/components/ui/callout';
import { Eyebrow, Heading } from '@/components/ui/layout';
import { BRAND_NAME } from '@/domain/brand';
import { READ_ONLY_TEXT, SCOPE_TEXT, SCOPE_WRITE } from '@/domain/mcp';
import type { ReactElement } from 'react';

/**
 * How much to allow, offered only when the app asked to change things: the
 * person may approve it as read-only instead. Editing is the default so an app
 * that needs it keeps working; the choice is posted as the `access` field.
 *
 * @returns the choice
 */
function AccessChoice(): ReactElement {
  return (
    <fieldset className="mb-6">
      <legend className="text-sm font-semibold">How much to allow</legend>
      <div className="mt-2 flex flex-col gap-2">
        <label className="flex items-start gap-3">
          <input
            type="radio"
            name="access"
            value="write"
            defaultChecked
            aria-label="Everything it asked for"
            className="focus-ring mt-1"
          />
          <span className="leading-relaxed">
            <span className="font-medium">Everything it asked for</span>, as
            listed above
          </span>
        </label>
        <label className="flex items-start gap-3">
          <input
            type="radio"
            name="access"
            value="read"
            aria-label="Read only"
            className="focus-ring mt-1"
          />
          <span className="leading-relaxed">
            <span className="font-medium">Read only</span>: {READ_ONLY_TEXT},
            but change nothing
          </span>
        </label>
      </div>
    </fieldset>
  );
}

/**
 * The approval screen's content: who is asking, what they may do, and a choice
 * to allow read-only access when the app asked to change things. The form posts
 * the signed query of the request to `/oauth/decision`.
 *
 * @param props - the app, the scopes asked, the person and the signed query
 * @returns the card
 */
export function ConsentCard({
  clientName,
  clientUri,
  scopes,
  email,
  oauthQuery,
}: Readonly<{
  clientName: string;
  clientUri?: string;
  scopes: readonly string[];
  email: string;
  oauthQuery: string;
}>): ReactElement {
  return (
    <>
      <Eyebrow>Connect an app</Eyebrow>
      <Heading as="h1" variant="h3" className="mt-2 wrap-break-word">
        Connect <span className="text-accent">{clientName}</span> to{' '}
        {BRAND_NAME}?
      </Heading>
      {clientUri ? (
        <p className="mt-3 text-muted">
          Published at{' '}
          <span className="font-semibold break-all">{clientUri}</span>. Check
          that this is the site you expect.
        </p>
      ) : null}
      <p className="mt-3 text-muted">
        Signed in as <span className="font-medium">{email}</span>. This app will
        be able to:
      </p>
      <ul className="mt-4 flex flex-col gap-3">
        {scopes.flatMap((scope) => {
          const text = Object.entries(SCOPE_TEXT).find(
            ([known]) => known === scope,
          )?.[1];
          return text === undefined
            ? []
            : [
                <li key={scope} className="flex items-start gap-3">
                  <CheckIcon
                    size="md"
                    className="mt-0.5 shrink-0 text-success"
                  />
                  <span className="leading-relaxed">{text}</span>
                </li>,
              ];
        })}
      </ul>
      <Callout className="mt-5">
        Only approve apps you trust. You can disconnect it any time from{' '}
        {BRAND_NAME}.
      </Callout>
      <form
        action="/oauth/decision"
        method="post"
        aria-label={`Approve or cancel connecting ${clientName}`}
        className="mt-6"
      >
        {scopes.includes(SCOPE_WRITE) ? <AccessChoice /> : null}
        <input type="hidden" name="oauth_query" value={oauthQuery} />
        <input type="hidden" name="scope" value={scopes.join(' ')} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button
            type="submit"
            name="decision"
            value="deny"
            variant="outline"
            size="lg"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            name="decision"
            value="approve"
            variant="primary"
            size="lg"
          >
            Approve
          </Button>
        </div>
      </form>
    </>
  );
}
