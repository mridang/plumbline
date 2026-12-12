import { services } from '@/domain/services';

/** The redirect URI a test client registers with. */
export const CLIENT_REDIRECT = 'https://assistant.example.com/callback';

/**
 * Register a public client the way an assistant does, with no session, through
 * the legacy `/oauth/register` path, and return its `client_id`.
 *
 * @returns the new client's id
 */
export async function registerPublicClient(): Promise<string> {
  const res = await services().identity.forward(
    new Request('https://plumbline.apps.mrida.ng/oauth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Test assistant',
        redirect_uris: [CLIENT_REDIRECT],
        token_endpoint_auth_method: 'none',
      }),
    }),
    '/oauth2/register',
  );
  const body: { client_id: string } = await res.json();
  return body.client_id;
}
