import { z } from 'zod';
import { Model } from '@/lib/core';

/** What trading an authorization code for a token needs; the redirect address only when the code was asked for with one. */
export class ExchangeCodeRequestModel extends Model({
  code: z.string(),
  redirectUri: z.string().optional(),
}) {}
/**
 *
 */
export type ExchangeCodeRequest = z.infer<
  typeof ExchangeCodeRequestModel.schema
>;
