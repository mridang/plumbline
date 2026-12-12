/**
 * @packageDocumentation
 *
 * What scanning needs from outside the module: the scanner's Durable Object
 * namespace. `src/domain/services.ts` hands in the Worker's `PROBE` binding,
 * which satisfies it, so the module never imports the Workers runtime.
 */

/**
 * The part of the scanner container's Durable Object namespace the Worker
 * uses: find the object of a name and send it a request. Every name has a
 * container of its own, so work under different names runs at the same time.
 */
export interface ScannerNamespace {
  // eslint-disable-next-line tslop/no-unknown-returns -- the object id is Cloudflare's opaque handle, only passed back to `get`
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}
