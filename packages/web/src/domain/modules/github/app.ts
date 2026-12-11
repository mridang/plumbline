/**
 * @packageDocumentation
 *
 * What the GitHub routes share: the cookie that holds the one-time state of a
 * round trip to GitHub, and where people land afterwards.
 */

/** The short-lived cookie holding the one-time `state` of a round trip to GitHub. */
export const GITHUB_STATE_COOKIE = 'plumbline_github_state';

/** Where people land after connecting, or with a reason connecting failed. */
export const GITHUB_PATH = '/github';
