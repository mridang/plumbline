import { z } from 'zod';
import { Model } from '@/lib/core';

/** The account an installation belongs to, when GitHub names one. */
export class InstallationAccount extends Model({ login: z.string() }) {}

/** One installation of the app. */
export class Installation extends Model({
  id: z.number().int(),
  account: InstallationAccount.schema.nullish(),
}) {}

/** A page of the installations of the app that a person can reach. */
export class InstallationsPage extends Model({
  installations: z.array(Installation.schema),
}) {}
