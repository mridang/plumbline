/**
 * @packageDocumentation
 *
 * What this app checks about itself for `GET /health`, beyond whether the
 * Worker is up and the database is bound (`lib/web/health.ts`, which the shell
 * answers). An app with nothing more to check answers that all
 * is well.
 */

/** The outcome of the app's own check. @public */
export interface AppHealth {
  /** Whether the app is healthy; false turns the answer into a 503. */
  readonly ok: boolean;
  /** Extra fields for the body of the answer. */
  readonly details: Readonly<Record<string, unknown>>;
}

/** Checks what the app itself needs to be well. @public */
export interface HealthCheck {
  /** The outcome of the check. */
  check(): Promise<AppHealth>;
}

/** The app's own check: nothing beyond the Worker answering. @public */
export class AppHealthCheck implements HealthCheck {
  /** The outcome of the check. */
  public async check(): Promise<AppHealth> {
    return { ok: true, details: {} };
  }
}

/** The health check of this app. @public */
export const appHealth: HealthCheck = new AppHealthCheck();
