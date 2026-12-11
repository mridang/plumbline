import { z } from 'zod';

/** The token GitHub hands back for an authorization code. */
export const TokenResponseSchema = z.object({
  access_token: z.string(),
  token_type: z.string().optional(),
  scope: z.string().optional(),
});
/**
 *
 */
export type TokenResponse = z.infer<typeof TokenResponseSchema>;
