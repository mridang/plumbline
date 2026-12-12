/**
 * @packageDocumentation
 *
 * What identity knows without touching a table: where people land around
 * signing in, the two scopes of the MCP endpoint and the resource they apply
 * to, the legacy OAuth paths and how a request on one is retargeted, how a
 * provider's callback is rewritten for Better Auth, which return paths stay on
 * this site, how an assistant's access is worded, and the shapes of what the
 * account page shows. The values Better Auth is configured with (the
 * callback paths registered with Google and GitHub, the extra user column
 * that links its user to the app's own row) are here too.
 */

import type { OAuthInstance, OAuthProvider } from '@/lib/oauth';
import type { Site } from './ports';

/** Where someone lands after signing in, unless they came from somewhere specific. */
export const LANDING_PATH = '/dashboard';

/** Where someone lands when signing in failed, with a fixed flag rather than any detail. */
export const SIGN_IN_FAILED_PATH = '/login?error=auth';

/** May see domains, their checks and their reports. */
export const SCOPE_READ = 'checks:read';
/** May remove sites and choose their checks (implies read). */
export const SCOPE_WRITE = 'checks:write';

/** Where the MCP endpoint is, relative to the site. */
export const MCP_PATH = '/mcp';

/** Names the resource the MCP scopes apply to. */
export class McpScopes {
  /**
   * The protected resource an access token is issued for: where the MCP
   * endpoint is on a site.
   *
   * @param siteUrl - the site's public address, with no trailing slash
   * @returns the resource's address
   */
  public mcpResource(siteUrl: string): string {
    return `${siteUrl}${MCP_PATH}`;
  }
}

/** Where Better Auth serves its endpoints. */
const AUTH_BASE_PATH = '/api/auth';

/** What a browser or an assistant may send to the OAuth paths cross-origin. */
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
} satisfies Readonly<Record<string, string>>;

/** Serves the old OAuth paths from the new ones. */
export class LegacyPaths {
  /**
   * The same request, addressed to the same path under Better Auth's base path.
   * The method, headers and body are kept; the query string is kept too.
   *
   * @param request - the request as it arrived
   * @param path - the path to send it to, relative to `/api/auth`, such as `/oauth2/token`
   * @returns the request to hand to Better Auth
   */
  public retarget(request: Request, path: string): Request {
    const url = new URL(request.url);
    const target = new URL(`${AUTH_BASE_PATH}${path}${url.search}`, url.origin);
    return new Request(target, request);
  }

  /**
   * The answer to a CORS preflight on a legacy path.
   *
   * @returns 204 with the CORS headers
   */
  public legacyPreflight(): Response {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
}

/** A connected app as the REST API returns it. */
export interface ConnectedApp {
  readonly id: string;
  readonly name: string;
  readonly scopes: readonly string[];
  readonly installs: number;
  readonly domain?: string;
  readonly last_used_at?: string;
  readonly uri?: string;
  readonly logo_uri?: string;
  readonly connected_at?: string;
}

/** Words the access a connected app has. */
export class ConnectedAppAccess {
  /**
   * How much an app may do, in a few words.
   *
   * @param scopes - what it was granted
   * @param installs - how many separate installs there are
   * @returns the label
   */
  public accessLabel(scopes: readonly string[], installs = 1): string {
    const access = scopes.includes(SCOPE_WRITE) ? 'Can edit' : 'Read only';
    return installs > 1 ? `${access} (${installs} installs)` : access;
  }
}

/**
 * Accepts only return paths that stay on this site.
 *
 * @public
 */
export class ReturnPathPolicy {
  /**
   * The path if it is a safe same-site path (starts with a single `/`, no
   * backslashes or control characters), otherwise undefined.
   *
   * @param value - the value from the query string
   * @returns the path when it is safe, otherwise `undefined`
   */
  public sanitise(value?: string | null): string | undefined {
    if (!value || !value.startsWith('/') || value.startsWith('//')) {
      return undefined;
    }
    return Array.from(value).some(
      (char) => char === '\\' || (char.codePointAt(0) ?? 0) < 0x20,
    )
      ? undefined
      : value;
  }
}

/** Rewrites the sign-in callback request. */
export class SignInCallback {
  /**
   * The request Better Auth should see for a provider's callback that arrived on
   * the path registered with the provider: the same request, on Better Auth's
   * own callback path for that provider.
   *
   * @param request - the request the provider sent the browser back with
   * @param provider - whose callback it is
   * @returns the request to hand to Better Auth
   */
  public callbackRequest(
    request: Request,
    provider: 'google' | 'github',
  ): Request {
    const { search } = new URL(request.url);
    const url = new URL(`/api/auth/callback/${provider}${search}`, request.url);
    return new Request(url, request);
  }
}

/** A person as the API shows them. */
export interface UserResource {
  readonly email: string;
  readonly name?: string;
  readonly picture?: string;
  readonly created_at: string;
}

/** The extra columns of this app's sign-in user: the link to its own row. */
export const USER_FIELDS = {
  appUserId: { type: 'number', required: false, input: false },
} as const;

/** Where Google sends people back after consent: the path registered with Google. */
export const GOOGLE_CALLBACK = '/auth/callback';

/** Where GitHub sends people back after a sign-in: the path registered with GitHub. */
export const GITHUB_CALLBACK = '/auth/github/callback';

/** The auth instance of this app. */
export type Auth = OAuthInstance<typeof USER_FIELDS>;

/** What sign-in is set up with: the secret that signs sessions and the providers. */
export interface AuthConfig {
  /** The secret that signs the session cookie. */
  readonly secret: string;
  /** The site's name and address, for the callbacks and the OAuth pages. */
  readonly site: Site;
  /** Signing in with Google. */
  readonly google: OAuthProvider;
  /** Signing in with GitHub, when it is set up. */
  readonly github?: OAuthProvider;
}
