/**
 * A function that answers with `answer` and remembers what it was called with,
 * for the tests of code that is handed a callback or a transport.
 *
 * @param answer - what each call returns
 * @returns the function, with the arguments of every call in `calls`
 */
export function recorder<Args extends readonly unknown[], Result>(
  answer: (...args: Args) => Result,
): ((...args: Args) => Result) & { readonly calls: Args[] } {
  const calls: Args[] = [];
  const record = (...args: Args): Result => {
    calls.push(args);
    return answer(...args);
  };
  return Object.assign(record, { calls });
}

/** The arguments of one call to `fetch`. */
type FetchArgs = Parameters<typeof fetch>;

/**
 * A `fetch` that answers every request with `respond` and remembers each
 * request it was sent.
 *
 * @param respond - makes the answer to a request
 * @returns the function, with the arguments of every call in `calls`
 */
export function recordingFetch(
  respond: () => Response | Promise<Response>,
): typeof fetch & { readonly calls: FetchArgs[] } {
  return recorder(async (..._request: FetchArgs): Promise<Response> =>
    respond(),
  );
}
