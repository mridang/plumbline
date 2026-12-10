import { z } from 'zod';

/** The files of a branch, as GitHub lists them. */
export const TreeSchema = z.object({
  tree: z.array(z.object({ path: z.string(), type: z.string() })),
});
