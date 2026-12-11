import { z } from 'zod';
import { Model } from '@/lib/core';

/** Who the person behind an access token is. */
export class GitHubUserResponseModel extends Model({
  id: z.number().int(),
  login: z.string(),
  name: z.string().nullish(),
  avatar_url: z.string().nullish(),
}) {}
/**
 *
 */
export type GitHubUserResponse = z.infer<typeof GitHubUserResponseModel.schema>;
