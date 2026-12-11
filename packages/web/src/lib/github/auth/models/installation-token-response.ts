import { z } from 'zod';

/** The short-lived token an installation of the app acts with. */
export const InstallationTokenResponseSchema = z.object({ token: z.string() });
/**
 *
 */
export type InstallationTokenResponse = z.infer<
  typeof InstallationTokenResponseSchema
>;
