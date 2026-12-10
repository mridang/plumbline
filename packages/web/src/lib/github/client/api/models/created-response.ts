import { z } from 'zod';

/** The answer to creating something: only its id is read. */
export const CreatedSchema = z.object({ id: z.number() });
