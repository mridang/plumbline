/**
 * @packageDocumentation
 *
 * Neutral edge-limit fixtures for the tests of `lib/cloudflare`: the generic
 * classes with their bindings named by kind, the overall binding and the
 * generic paths. The apps supply their own of these.
 */

import type { ClassSpec, GenericClass, GenericPaths } from '@/lib/cloudflare';

/** The generic classes, each with a binding named after its kind. */
export const GENERIC_CLASSES: Readonly<Record<GenericClass, ClassSpec>> = {
  cover: {
    binding: 'cover',
    counted: 'person',
    periodSeconds: 60,
    style: 'problem',
  },
  api: {
    binding: 'api',
    counted: 'person',
    periodSeconds: 60,
    style: 'problem',
  },
  discovery: {
    binding: 'discovery',
    counted: 'address',
    periodSeconds: 60,
    style: 'text',
  },
  reports: {
    binding: 'reports',
    counted: 'address',
    periodSeconds: 60,
    style: 'text',
  },
  site: {
    binding: 'site',
    counted: 'address',
    periodSeconds: 60,
    style: 'text',
  },
};

/** The binding that counts every person-counted request by address too. */
export const OVERALL_BINDING = 'overall';

/** The generic paths, with no static files, discovery files or reports; a test adds its own. */
export const GENERIC_PATHS: GenericPaths = {
  staticPrefixes: [],
  discoveryPaths: new Set(),
  reportPath: '/reports',
  apiPrefixes: ['/api/', '/rpc/'],
  coverPaths: new Set(['/img']),
  classes: GENERIC_CLASSES,
};
