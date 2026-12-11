/**
 * @packageDocumentation
 *
 * The app's settings: the text values the Worker reads from its environment,
 * parsed once when the composition root builds the services, so a bad value
 * fails there with a {@link ModelError} naming each problem. Every setting is
 * optional. The features that need one (the GitHub App, web push, the
 * signed-in sign-in with Google) are switched off while their settings are
 * missing, and nothing else about the site changes. Bindings (the database, the
 * queues, the Durable Objects, the assets) are objects, not text, so they are
 * not settings and stay out of this model.
 */

import { z } from 'zod';
import { Model } from '@/lib/core';

/** The text settings of the app. A field left unset is `undefined`. */
export class AppSettings extends Model({
  SESSION_SECRET: z.string().optional(),
  SCAN_SECRET: z.string().optional(),
  GOOGLE_OAUTH_CLIENT_ID: z.string().optional(),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().optional(),
  GITHUB_APP_ID: z.string().optional(),
  GITHUB_APP_SLUG: z.string().optional(),
  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  GITHUB_PRIVATE_KEY: z.string().optional(),
  GITHUB_WEBHOOK_SECRET: z.string().optional(),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
}) {}

/** The environment names of the text settings, the only keys `settingsOf` reads. */
const SETTING_NAMES = [
  'SESSION_SECRET',
  'SCAN_SECRET',
  'GOOGLE_OAUTH_CLIENT_ID',
  'GOOGLE_OAUTH_CLIENT_SECRET',
  'GITHUB_APP_ID',
  'GITHUB_APP_SLUG',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'GITHUB_PRIVATE_KEY',
  'GITHUB_WEBHOOK_SECRET',
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'VAPID_SUBJECT',
] as const;

/** One of the text settings' environment names. */
export type SettingName = (typeof SETTING_NAMES)[number];

/**
 * Parse the app's settings from the Worker's environment. Only the text
 * settings are read, so bindings and test seams passed in the same object are
 * ignored.
 *
 * @param env - the Worker's environment, or any object that carries the settings
 * @returns the parsed settings
 * @throws {ModelError} when a setting is present but not text
 */
export function settingsOf(
  env: Readonly<Partial<Record<SettingName, unknown>>>,
): AppSettings {
  return AppSettings.parse(
    Object.fromEntries(SETTING_NAMES.map((name) => [name, env[name]])),
  );
}
