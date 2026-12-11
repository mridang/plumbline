import { z } from 'zod';
import { Model } from '@/lib/core';

/** The token GitHub hands back for an installation. */
export class InstallationTokenResponseModel extends Model({
  token: z.string(),
}) {}

/** The token GitHub hands back, as the plain shape it reports. */
export type InstallationTokenResponse = z.output<
  typeof InstallationTokenResponseModel.schema
>;
