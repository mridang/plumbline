/**
 * @packageDocumentation
 *
 * How the app talks HTTP outside its own pages. `OutboundFetch` wraps a
 * `fetch` so every request to GitHub, Google or a push service carries the
 * app's `User-Agent`. `ProblemResponses` and `ProblemError` are the browser
 * side of the API's RFC 9457 error responses: they turn a refusal back into a
 * sentence to show and let a caller handle every failed request one way.
 *
 * The module needs nothing from other modules. Other code imports it only
 * through this barrel.
 *
 * @example
 * ```ts
 * import { OutboundFetch, ProblemResponses } from '@/domain/modules/http';
 *
 * const send = new OutboundFetch().identifiedFetch(fetch);
 * const res = await send('https://api.github.com/repos');
 * await new ProblemResponses().ensureOk(res);
 * ```
 */

export { OutboundFetch, ProblemResponses } from './service';
export { USER_AGENT, ProblemError } from './model';
