/**
 * @packageDocumentation
 *
 * Tracking the problems of a site's checks as issues on GitHub. Each check
 * that finds a problem gets one issue: it is opened when the problem first
 * appears, edited when what it finds changes, and reopened with a comment when
 * the problem comes back. A person who closes such an issue while the problem
 * is still there gets it reopened, a few times at most. A run opens only as
 * many new issues as its budget allows, and the claim it takes first makes
 * sure two deliveries cannot open two issues for one check. The module owns no
 * table: the store of the issues, the words, the GitHub error tests and the
 * fingerprint come in through ports.
 *
 * Other code imports it only through this barrel and gets its instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { CheckSyncer } from '@/domain/modules/tracking';
 *
 * const syncer = new CheckSyncer(store, words, errors, fingerprint);
 * const action = await syncer.syncCheck(context, report, budget, check, found, stored, now);
 * ```
 */

export { CheckSyncer } from './service';
