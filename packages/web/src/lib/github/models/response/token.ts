import { z } from 'zod';

/** The answer to trading a sign-in code. */
export const OAuthTokenSchema = z.object({
  access_token: z.string().optional(),
});

/** The answer to asking for an installation access token. */
export const InstallationTokenSchema = z.object({ token: z.string() });
