/**
 * @packageDocumentation
 *
 * The refusal class now lives in `lib/endpoint`, so the REST API, the webhooks
 * and the MCP endpoint throw and recognise one `ApiError`. This file re-exports
 * it so that existing importers of `@/lib/api` keep working unchanged.
 */

export { ApiError, problemFor } from '@/lib/endpoint';
export type { ProblemExtra } from '@/lib/endpoint';
