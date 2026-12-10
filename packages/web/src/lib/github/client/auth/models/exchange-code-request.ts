import { z } from 'zod';

/** What trading an authorization code for a token needs; the redirect address only when the code was asked for with one. */
export const ExchangeCodeRequestSchema = z.object({
  code: z.string(),
  redirectUri: z.string().optional(),
});
/**
 *
 */
export type ExchangeCodeRequest = z.infer<typeof ExchangeCodeRequestSchema>;
