/**
 * Signs the person out: ends the session on the server, then goes to the front
 * page whether or not that request succeeded (a failed request must not leave
 * them stuck on a page that thinks they are still signed in).
 *
 * @param transport - sends the request; the browser's `fetch` by default
 * @param goTo - takes the browser to a page; a full page load by default
 */
export async function signOut(
  transport: typeof fetch = async (url, init) => fetch(url, init),
  goTo: (path: string) => void = (path) => {
    globalThis.window.location.assign(path);
  },
): Promise<void> {
  try {
    await transport('/api/sessions/self', { method: 'DELETE' });
  } catch {
    // Nothing to do about it here: the front page below shows what is true.
  }
  goTo('/');
}
