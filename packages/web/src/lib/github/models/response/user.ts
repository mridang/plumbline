import { z } from 'zod';

/** What GitHub says about the person who signed in. */
export const GitHubUserSchema = z.object({
  id: z.number().int(),
  login: z.string(),
  name: z.string().nullish(),
  avatar_url: z.string().nullish(),
});
