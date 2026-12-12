/**
 * @packageDocumentation
 *
 * The reports behind the checks on pull requests. Each is stored under a
 * random id, which is the only way to find it, so the link in the check opens
 * the report without signing in and nobody else can list them. Reports older
 * than {@link KEEP_DAYS} are removed whenever a new one is saved, through the
 * `created_at` index.
 */

import { and, eq, lt } from 'drizzle-orm';

import { previewReports } from './schema';
import { KEEP_DAYS } from './model';
import type { PreviewFinding, PreviewReportRow } from './model';
import type { Database } from '@/lib/cloudflare';

/**
 * Whether a value read back from storage is a finding as it was stored.
 *
 * @param value - the value
 * @returns whether it is a finding
 */
function isFinding(value: unknown): value is PreviewFinding {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const hasId = 'id' in value && typeof value.id === 'string';
  const hasMessage = 'message' in value && typeof value.message === 'string';
  const hasSeverity =
    'severity' in value &&
    typeof value.severity === 'string' &&
    ['error', 'warning', 'hint'].includes(value.severity);
  return hasId && hasMessage && hasSeverity;
}

/** Reads and writes preview reports rows through one database. */
export class PreviewReportRepository {
  /**
   * Make the repository.
   *
   * @param db - the database the rows are read from and written to
   */
  constructor(private readonly db: Database) {}

  /** Keep a report and return its id; reports past their time are removed. */
  async savePreviewReport(
    report: Readonly<{
      repo: string;
      sha: string;
      url: string;
      findings: readonly PreviewFinding[];
    }>,
    now = new Date(),
  ): Promise<string> {
    const id = crypto.randomUUID();
    const count = (severity: PreviewFinding['severity']): number =>
      report.findings.filter((found) => found.severity === severity).length;
    const errors = count('error');
    const warnings = count('warning');
    const hints = count('hint');
    const inserted = this.db.insert(previewReports).values({
      id,
      repo: report.repo,
      sha: report.sha,
      url: report.url,
      errors,
      warnings,
      hints,
      findings: JSON.stringify(report.findings),
      created_at: now.toISOString(),
    });
    await inserted;
    const cutoff = new Date(now.getTime() - KEEP_DAYS * 24 * 60 * 60 * 1000);
    await this.db
      .delete(previewReports)
      .where(lt(previewReports.created_at, cutoff.toISOString()));
    return id;
  }

  /**
   * The id of the report already made for this commit of this preview, or
   * undefined: the same commit is checked once, however many times its
   * deployment is reported.
   */
  async reportOfCommit(
    repo: string,
    sha: string,
    url: string,
  ): Promise<string | undefined> {
    const [row] = await this.db
      .select({ id: previewReports.id })
      .from(previewReports)
      .where(
        and(
          eq(previewReports.repo, repo),
          eq(previewReports.sha, sha),
          eq(previewReports.url, url),
        ),
      )
      .limit(1);
    return row?.id;
  }

  /** The report with this id, or undefined. */
  async getPreviewReport(id: string): Promise<PreviewReportRow | undefined> {
    const [row] = await this.db
      .select()
      .from(previewReports)
      .where(eq(previewReports.id, id))
      .limit(1);
    if (!row) {
      return undefined;
    }
    try {
      const value: unknown = JSON.parse(row.findings);
      return {
        ...row,
        findings: Array.isArray(value)
          ? value.filter((item) => isFinding(item))
          : [],
      };
    } catch {
      return { ...row, findings: [] };
    }
  }
}
