import { z } from 'zod';
import { Model } from '@/lib/core';

/** The token GitHub hands back for an authorization code. */
export class TokenResponseModel extends Model({
  access_token: z.string(),
  token_type: z.string().optional(),
  scope: z.string().optional(),
}) {}
/**
 *
 */
export type TokenResponse = z.infer<typeof TokenResponseModel.schema>;
