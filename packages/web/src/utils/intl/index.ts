/**
 * @packageDocumentation
 *
 * Locale-aware text helpers built on the standard `Intl` APIs, so ordering,
 * counts, dates and lists are right for real-world text ("Éclair" sorts with E,
 * "1 item" vs "2 items", "3 days ago") instead of relying on code-unit
 * comparisons and hand-rolled plural checks.
 *
 * Everything here uses one fixed locale, English. The interface text around
 * these values is English, so mixing in the visitor's locale would produce
 * half-translated sentences, and a fixed locale keeps server and browser output
 * identical (no hydration mismatches, stable API messages). Changing the
 * `LOCALE` constant in `locale.ts` is the single switch if the app is ever
 * translated.
 *
 * The folder has parts that each do one job. `types` holds the
 * {@link TextFormatter} contract and the {@link Moment} type. `numbers`,
 * `time` and `text` are three writers, one per kind of thing written.
 * `english` holds {@link EnglishTextFormatter}, which implements the contract by
 * handing each call to the right writer, and the shared {@link intl} instance
 * the app uses.
 *
 * ```ts
 * import { intl } from '@/utils/intl';
 *
 * intl.countOf(2, 'item'); // "2 items"
 * intl.formatSize(640_000_000); // "640 MB"
 * intl.listAnd(['Ada', 'Grace']); // "Ada and Grace"
 * ```
 */
export type { Moment, TextFormatter } from './types';
export { EnglishTextFormatter, intl } from './english';
