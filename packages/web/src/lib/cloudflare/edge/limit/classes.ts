/**
 * @packageDocumentation
 *
 * The classes of request the edge counts separately and what it knows about each: its binding, who is counted, its period and how a refusal is worded.
 */

/**
 * @packageDocumentation
 *
 * The first line of defence against floods and runaway scripts: Cloudflare's
 * Workers Rate Limiting bindings, checked in the Worker before the app (and so
 * before the database, a model or an outbound fetch) is touched. Every request
 * that is not a static file belongs to one class. Each class has its own
 * binding, whose limit and period are declared in `wrangler.jsonc` (a period is
 * 10 or 60 seconds), and says who is counted: the caller's network address, or,
 * for the signed-in API, the person (a hash of their session cookie, so many
 * people behind one office address do not share a budget).
 *
 * The classes every app has (pages, the API, pictures, discovery files and
 * browser reports) are here. An app with more adds its own and says which
 * request belongs to which.
 */

/**
 * One Workers Rate Limiting binding: `limit` says whether `key` may go ahead.
 *
 * @public
 */
export interface RateLimitBinding {
  /**
   * Count one hit and say whether it may go ahead.
   *
   * @param options - what to count
   * @param options.key - what is counted, such as a hashed address or session
   * @returns whether the key may go ahead
   */
  limit(options: {
    /** What is counted. */
    readonly key: string;
  }): Promise<{
    /** Whether the key may go ahead. */
    readonly success: boolean;
  }>;
}

/**
 * Who a class counts.
 *
 * @public
 */
export type Counted = 'address' | 'person' | 'token';

/**
 * How a refusal is worded, so each kind of client can read it.
 *
 * @public
 */
export type RefusalStyle = 'jsonrpc' | 'oauth' | 'problem' | 'text';

/**
 * What the edge knows about a class.
 *
 * @public
 */
export interface ClassSpec {
  /** The name of the binding (in `wrangler.jsonc`) that counts it. */
  readonly binding: string;
  /** Who is counted. */
  readonly counted: Counted;
  /** The binding's period in seconds, which is also what a refused caller is told to wait. */
  readonly periodSeconds: 10 | 60;
  /** How a caller over the limit is told. */
  readonly style: RefusalStyle;
}

/**
 * The kinds of request every app counts separately.
 *
 * @public
 */
export type GenericClass = 'site' | 'api' | 'cover' | 'discovery' | 'reports';

/**
 * The classes of an app and the rule that sorts a request into one.
 *
 * @public
 */
export interface EdgeLimits {
  /** The paths that are not pages, so the limiter can sort the rest into the generic classes by itself. */
  readonly generic?: GenericPaths;
  /** Every class the app counts, by name. */
  readonly classes: Readonly<Record<string, ClassSpec>>;
  /**
   * The class of a request, or undefined for one that is not counted at all (a static file).
   *
   * @param request - the incoming request
   * @returns the class name, or `undefined` for a request that is not counted
   */
  readonly classify: (request: Request) => string | undefined;
  /** The name of the cookie that carries a session, or undefined for an app with no sign-in. */
  readonly sessionCookie: string | undefined;
}

/**
 * The classes every app has, with their bindings. The limits themselves are in
 * `wrangler.jsonc` (a test keeps the two in step).
 *
 * @public
 */
export const GENERIC_CLASSES: Readonly<Record<GenericClass, ClassSpec>> = {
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

/** Which paths are not pages: the app tells the limiter, which sorts everything else by itself. */
export interface GenericPaths {
  /** Path prefixes served as static files, which are not counted. */
  readonly staticPrefixes: readonly string[];
  /** The root files crawlers read. */
  readonly discoveryPaths: ReadonlySet<string>;
  /** Where browsers send their policy reports. */
  readonly reportPath: string;
}
