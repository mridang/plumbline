/**
 * @packageDocumentation
 *
 * The fingerprint of what a check found, kept with the issue that reports it,
 * so an issue is edited only when the problems changed.
 */

import type { StoredFinding } from './model';

/** Signs the findings of an issue. */
export class IssueSignature {
  /**
   * A fingerprint of a set of findings: the same findings give the same text in
   * any order. Numbers in a message are left out, because a message that says
   * "took 1234 ms" is the same problem when it takes 1300.
   */
  public async signatureOf(
    findings: readonly StoredFinding[],
  ): Promise<string> {
    if (findings.length === 0) {
      return '';
    }
    const text = findings
      .map(
        (found) =>
          `${found.id}\n${found.message.replaceAll(/\d+(\.\d+)?/gu, '#')}`,
      )
      .toSorted((a, b) => (a < b ? -1 : Number(a > b)))
      .join('\n\n');
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(text),
    );
    return Buffer.from(digest, 0, 8).toString('hex');
  }
}
