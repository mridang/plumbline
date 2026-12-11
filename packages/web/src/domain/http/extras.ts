/**
 * @packageDocumentation
 *
 * What this app adds to the shared edge code (`edge-limits.ts`, used by
 * `worker-server.ts`): which request counts against which rate limit, beyond the
 * classes every app has. It is the one place an app says what it is protecting.
 * Starting a scan and fetching for one are the costly things here (a scan makes
 * a few hundred fetches through the Worker), so each has a class of its own,
 * counted by network address, since scanning needs no sign-in. The sign-in,
 * approval, token and MCP classes are the ones chowdown has.
 */

import { CSP_REPORT_PATH, DISCOVERY_PATHS, STATIC_PREFIXES } from './site';
import { EdgeRequestClassifier } from './edge-request-classifier';
import type { OwnClass } from './edge-request-classifier';
import type { ClassSpec, EdgeLimits, GenericClass } from '@/lib/cloudflare';

/**
 * Every class this app counts, with its binding (limits in `wrangler.jsonc`):
 * sign-in and approval flows are slow human actions, the token endpoint serves
 * assistants that share egress addresses, and a scan runs every check on a container.
 */
const CLASSES: Readonly<Record<OwnClass, ClassSpec>> = {
  auth: {
    binding: 'RL_AUTH',
    counted: 'address',
    periodSeconds: 60,
    style: 'text',
  },
  token: {
    binding: 'RL_TOKEN',
    counted: 'address',
    periodSeconds: 60,
    style: 'oauth',
  },
  register: {
    binding: 'RL_REGISTER',
    counted: 'address',
    periodSeconds: 60,
    style: 'oauth',
  },
  mcp: {
    binding: 'RL_MCP',
    counted: 'token',
    periodSeconds: 60,
    style: 'jsonrpc',
  },
  mcpAnonymous: {
    binding: 'RL_MCP_ANONYMOUS',
    counted: 'address',
    periodSeconds: 60,
    style: 'jsonrpc',
  },
  scan: {
    binding: 'RL_SCAN',
    counted: 'address',
    periodSeconds: 60,
    style: 'problem',
  },
};

/**
 * The bindings of the classes every app counts (pages, the API, pictures,
 * discovery files, browser reports), with their limits in `wrangler.jsonc`.
 */
const GENERIC: Readonly<Record<GenericClass, ClassSpec>> = {
  cover: {
    binding: 'RL_COVER',
    counted: 'person',
    periodSeconds: 60,
    style: 'problem',
  },
  api: {
    binding: 'RL_API',
    counted: 'person',
    periodSeconds: 60,
    style: 'problem',
  },
  discovery: {
    binding: 'RL_DISCOVERY',
    counted: 'address',
    periodSeconds: 60,
    style: 'text',
  },
  reports: {
    binding: 'RL_REPORTS',
    counted: 'address',
    periodSeconds: 60,
    style: 'text',
  },
  site: {
    binding: 'RL_SITE',
    counted: 'address',
    periodSeconds: 60,
    style: 'text',
  },
};

/** Sorts the requests this app counts specially. */
const classifier = new EdgeRequestClassifier();

/** What this app counts, and how a request is sorted into it. */
export const EDGE_LIMITS: EdgeLimits = {
  classes: CLASSES,
  classify: (request) => classifier.classify(request),
  generic: {
    staticPrefixes: STATIC_PREFIXES,
    discoveryPaths: DISCOVERY_PATHS,
    reportPath: CSP_REPORT_PATH,
    apiPrefixes: ['/api/', '/rpc/'],
    coverPaths: new Set(['/img']),
    classes: GENERIC,
  },
  sessionCookie: 'better-auth.session_token',
  overallBinding: 'RL_ADDRESS',
};
