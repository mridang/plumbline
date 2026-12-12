/**
 * @packageDocumentation
 *
 * The small vocabulary shared by the module's two services: the name the app
 * sends to the servers it calls, and the error a refused API request becomes.
 */

/** The name the app sends in the `User-Agent` header of its outbound requests. */
export const USER_AGENT = 'plumbline';

/**
 * An API refusal whose message is already a sentence fit to show a person.
 * Callers tell it apart from a network failure, whose message ("Failed to
 * fetch") helps nobody, and show its text as it is.
 */
export class ProblemError extends Error {
  override readonly name = 'ProblemError';
}
