import { z } from 'zod';

/** Who the person behind an access token is. */
export const GitHubUserResponseSchema = z.object({
  id: z.number().int(),
  login: z.string(),
  name: z.string().nullish(),
  avatar_url: z.string().nullish(),
});
/**
 *
 */
export type GitHubUserResponse = z.infer<typeof GitHubUserResponseSchema>;
