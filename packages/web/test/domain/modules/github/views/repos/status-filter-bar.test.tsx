import { describe, expect, it } from '@jest/globals';

import { NO_FILTER, countsOf } from '@/domain/modules/github/views/repos/site-filter';
import { StatusFilterBar } from '@/domain/modules/github/views/repos/status-filter-bar';
import { htmlAt } from '../../../../../helpers/render';

/** Matches the pressed failing filter button. */
const PRESSED_FAILING_BUTTON =
  /aria-pressed="true"[^>]*>(?:<[^>]+>)*[^<]*Failing/u;

const labels = (html: string): string[] =>
  Array.from(html.matchAll(/<button[^>]*>(.*?)<\/button>/gu), (m) =>
    m[1]!
      .split('<')
      .map((piece, index) =>
        index === 0 ? piece : piece.slice(piece.indexOf('>') + 1),
      )
      .join(' ')
      .replaceAll(/\s+/gu, ' ')
      .trim(),
  );

describe('StatusFilterBar', () => {
  it('always has the same chips in the same order, at zero too', () => {
    const empty = labels(
      htmlAt(
        <StatusFilterBar
          counts={countsOf([])}
          filter={NO_FILTER}
          onChange={() => {}}
        />,
      ),
    );
    expect(empty).toEqual([
      'All 0',
      'Failing 0',
      'Warnings 0',
      'Passing 0',
      'Checking 0',
      'Unchecked 0',
      'Unresponsive 0',
      'Show paused 0',
    ]);
  });

  it('presses All when nothing is set, and the chosen chip otherwise', () => {
    const none = htmlAt(
      <StatusFilterBar
        counts={countsOf([])}
        filter={NO_FILTER}
        onChange={() => {}}
      />,
    );
    expect(none.match(/aria-pressed="true"/gu)).toHaveLength(1);
    const failing = htmlAt(
      <StatusFilterBar
        counts={countsOf([])}
        filter={{ status: 'failing', paused: true }}
        onChange={() => {}}
      />,
    );
    expect(failing.match(/aria-pressed="true"/gu)).toHaveLength(2);
    expect(failing).toMatch(PRESSED_FAILING_BUTTON);
  });

  it('is a labelled group of real buttons', () => {
    const out = htmlAt(
      <StatusFilterBar
        counts={countsOf([])}
        filter={NO_FILTER}
        onChange={() => {}}
      />,
    );
    expect(out).toContain('<fieldset');
    expect(out).toContain('type="button"');
  });
});
