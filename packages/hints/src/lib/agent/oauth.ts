import {
  bareHost,
  isHtml,
  isLoopback,
  isOk,
  isText,
  missingReason,
  parseJsonObject,
  pretty,
  result,
  urlOf,
} from './utility.js';
import type { AgentEnv, CheckResult, Evidence } from './types.js';

/** Matches the `resource_metadata` parameter of a `WWW-Authenticate` challenge. */
const RESOURCE_METADATA_PARAMETER = /resource_metadata="([^"]+)"/iu;

/**
 * True for an identifier URL as RFC 8414 (issuer) and RFC 9728 (resource)
 * define it: an `https` URL without fragment or query. Plain http is
 * accepted for local development hosts only.
 */
export function isIdentifierUrl(value: unknown): value is string {
  if (!isText(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    const secure =
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && isLoopback(url.hostname));
    return secure && url.hash === '' && url.search === '';
  } catch {
    return false;
  }
}

/**
 * OAuth/OIDC discovery: `/.well-known/openid-configuration`, else
 * `/.well-known/oauth-authorization-server` (RFC 8414), is a JSON document
 * with a valid `issuer` URL.
 */
/** What the discovery documents said: the first valid issuer, or the reasons and evidence for each failure. */
interface DiscoveryProbe {
  readonly valid?: { readonly path: string; readonly issuer: string };
  readonly reasons: readonly string[];
  readonly evidence?: Evidence;
}

/**
 * Probes the documents in order and stops at the first valid issuer. Either
 * document is enough: the reasons and evidence are kept for the failure only.
 */
async function probeDiscoveryDocuments(
  env: AgentEnv,
  paths: readonly string[],
  failed: Omit<DiscoveryProbe, 'valid'>,
): Promise<DiscoveryProbe> {
  if (paths.length === 0) {
    return failed;
  }
  const [path, ...others] = paths;
  const probe = await env.probe(path);
  const json = parseJsonObject(probe);
  if (json && isIdentifierUrl(json.issuer)) {
    return { valid: { path, issuer: json.issuer }, reasons: failed.reasons };
  }
  const reasons = [
    ...failed.reasons,
    json ? `${path} has no valid issuer URL` : missingReason(path, probe),
  ];
  // Point at a document that exists but is wrong, else at the first path.
  const evidence =
    failed.evidence ??
    (json ? { resource: urlOf(env, path), snippet: pretty(json) } : undefined);
  return probeDiscoveryDocuments(env, others, { reasons, evidence });
}

export async function checkOauthDiscovery(env: AgentEnv): Promise<CheckResult> {
  const id = 'agent-oauth-discovery';
  const paths = [
    '/.well-known/openid-configuration',
    '/.well-known/oauth-authorization-server',
  ];
  const probed = await probeDiscoveryDocuments(env, paths, { reasons: [] });
  if (probed.valid) {
    return result(
      id,
      'discovery',
      true,
      `${probed.valid.path} names issuer ${probed.valid.issuer}.`,
    );
  }
  return result(
    id,
    'discovery',
    false,
    `${probed.reasons.join('; ')}.`,
    probed.evidence ?? {
      resource: urlOf(env, paths[0]),
      snippet: pretty({
        issuer: env.origin,
        authorization_endpoint: `${env.origin}/authorize`,
        token_endpoint: `${env.origin}/token`,
        jwks_uri: `${env.origin}/.well-known/jwks.json`,
      }),
    },
  );
}

const RESOURCE_PATH = '/.well-known/oauth-protected-resource';

/**
 * OAuth protected resource metadata (RFC 9728): the JSON at
 * `/.well-known/oauth-protected-resource` has a `resource` that is a URL on
 * this site.
 */
export async function checkOauthProtectedResource(
  env: AgentEnv,
): Promise<CheckResult> {
  const id = 'agent-oauth-protected-resource';
  const rootProbe = await env.probe('/.well-known/oauth-protected-resource');
  const rootJson = parseJsonObject(rootProbe);
  // RFC 9728 section 5: a 401 challenge names the metadata URL in the
  // `resource_metadata` parameter of WWW-Authenticate.
  const home = rootJson ? undefined : await env.probe('/');
  const url = rootJson
    ? null
    : RESOURCE_METADATA_PARAMETER.exec(home?.headers['www-authenticate'] ?? '');
  const json =
    rootJson ?? (url ? parseJsonObject(await env.probe(url[1])) : null);
  const source = url
    ? new URL(url[1], env.origin).href
    : (rootProbe?.url ?? urlOf(env, RESOURCE_PATH));
  if (!json) {
    return result(
      id,
      'discovery',
      false,
      `${missingReason('/.well-known/oauth-protected-resource', rootProbe)}.`,
      {
        resource: source,
        snippet: pretty({
          resource: env.origin,
          authorization_servers: [env.origin],
        }),
      },
    );
  }
  if (!isIdentifierUrl(json.resource)) {
    return result(
      id,
      'discovery',
      false,
      'The metadata has no valid resource URL.',
      { resource: source, snippet: pretty(json) },
    );
  }
  const resource = new URL(json.resource);
  if (bareHost(resource.hostname) !== bareHost(env.host)) {
    return result(
      id,
      'discovery',
      false,
      `The resource ${json.resource} is not on ${env.host}.`,
      {
        resource: source,
        snippet: `"resource": ${JSON.stringify(json.resource)}`,
      },
    );
  }
  // isitagentready.com requires the metadata at the root well-known path to
  // describe the site itself. RFC 9728 section 3.1 puts the metadata of a
  // resource that has a path under that path, for example
  // /.well-known/oauth-protected-resource/api/mcp for /api/mcp.
  if (resource.pathname !== '/') {
    return result(
      id,
      'discovery',
      false,
      `The resource ${json.resource} does not match the site; metadata for a resource with a path belongs at /.well-known/oauth-protected-resource${resource.pathname}.`,
      {
        resource: source,
        snippet: `"resource": ${JSON.stringify(json.resource)}`,
      },
    );
  }
  return result(
    id,
    'discovery',
    true,
    `The metadata describes resource ${json.resource}.`,
  );
}

/**
 * Auth.md: `/auth.md` holds registration instructions for agents, or the
 * authorization server metadata has an `agent_auth` block.
 */
export async function checkAuthMd(env: AgentEnv): Promise<CheckResult> {
  const id = 'agent-auth-md';
  const parsedDocument = await env.probe('/auth.md');
  if (
    isOk(parsedDocument) &&
    !isHtml(parsedDocument) &&
    parsedDocument.body.trim().length > 0
  ) {
    return result(id, 'discovery', true, '/auth.md exists.');
  }
  const meta = parseJsonObject(
    await env.probe('/.well-known/oauth-authorization-server'),
  );
  if (meta && 'agent_auth' in meta) {
    return result(
      id,
      'discovery',
      true,
      'The authorization server metadata has an agent_auth block.',
    );
  }
  return result(
    id,
    'discovery',
    false,
    `${missingReason('/auth.md', parsedDocument)}.`,
    {
      resource: parsedDocument?.url ?? urlOf(env, '/auth.md'),
      snippet: `# Authentication\n\nAgents register at ${env.origin}/register and receive credentials for ${env.origin}/api.`,
    },
  );
}
