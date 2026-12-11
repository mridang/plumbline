/**
 * @packageDocumentation
 *
 * Turns what a browser sent into short, printable text: a report comes from
 * anyone, so every string is cut and cleaned before it reaches a log line.
 */

/**
 * Cuts and cleans text from a report.
 *
 * @public
 */
export class ReportText {
  /**
   * `value` as text cut to `limit` characters, printable only, or '' if it is not text.
   *
   * @param value - what the browser sent
   * @param limit - the longest result
   * @returns printable text of at most `limit` characters
   */
  public short(value: unknown, limit: number): string {
    if (typeof value !== 'string') {
      return '';
    }
    // Control characters (a line break in a log line could pass for another line) become spaces.
    const head = value.slice(0, limit * 2);
    const printable = Array.from(head, (char) => {
      const code = char.codePointAt(0) ?? 0;
      return code < 32 || code === 127 ? ' ' : char;
    }).join('');
    return printable.replaceAll(/\s+/gu, ' ').trim().slice(0, limit);
  }

  /**
   * The path of an address, without its origin, query or fragment; '' when it is not one.
   *
   * @param address - an address from a report
   * @returns the path, or an empty string
   */
  public pathOf(address: string): string {
    try {
      return new URL(address).pathname.slice(0, 200);
    } catch {
      return '';
    }
  }
}
