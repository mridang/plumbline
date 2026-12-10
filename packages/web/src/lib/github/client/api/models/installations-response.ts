import { z } from 'zod';

/** A page of the installations of the app that a person can reach. */
export const InstallationsPageSchema = z.object({
  installations: z.array(
    z.object({
      id: z.number().int(),
      account: z.object({ login: z.string() }).nullish(),
    }),
  ),
});
