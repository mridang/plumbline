import { z } from 'zod';

/** A pull request as GitHub reports it back. */
export const PullSchema = z.object({
  number: z.number(),
  merged_at: z.string().nullish(),
});

/** A pull request that contains a commit. */
export type PullRef = z.infer<typeof PullSchema>;
