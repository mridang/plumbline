import { describe, expect, it } from '@jest/globals';

import {
  backdropClickHandler,
  cancelHandler,
  Dialog,
  closedBy,
  hasDescription,
  LEAVE_MS,
  supportsLightDismiss,
  syncModal,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/lib/ui/base/dialog';
import { recorder } from '../../../helpers/recorder';
import { html } from '../../../helpers/render';

/** Captures the aria-describedby id. */
const ARIA_DESCRIBEDBY_PATTERN = /aria-describedby="([^"]+)"/u;

/** Captures the aria-labelledby id. */
const ARIA_LABELLEDBY_PATTERN = /aria-labelledby="([^"]+)"/u;

/** Matches an empty dialog element. */
const EMPTY_DIALOG_PATTERN = /<dialog[^>]*><\/dialog>/u;

/** Matches the open button trigger with its shadow class. */
const OPEN_BUTTON_PATTERN =
  /<button type="button" class="shadow-sm">Open<\/button>/u;

/** A dialog with a title and a description, open or closed as told. */
const sample = (open: boolean, props: { showClose?: boolean } = {}) =>
  html(
    <Dialog open={open}>
      <DialogTrigger className="shadow-sm">Open</DialogTrigger>
      <DialogContent closeLabel="Close filters" {...props}>
        <DialogTitle>Filters</DialogTitle>
        <DialogDescription>Narrow the list.</DialogDescription>
      </DialogContent>
    </Dialog>,
  );

describe('Dialog', () => {
  it('has a button that opens it, and no content while it is closed', () => {
    const out = sample(false);
    expect(out).toMatch(OPEN_BUTTON_PATTERN);
    expect(out).toMatch(EMPTY_DIALOG_PATTERN);
    expect(out).not.toContain('Filters');
  });

  it('shows its content when open', () => {
    const out = sample(true);
    expect(out).toContain('Filters');
    expect(out).toContain('Narrow the list.');
  });

  it('is named and described by its title and description', () => {
    const out = sample(true);
    const labelledBy = ARIA_LABELLEDBY_PATTERN.exec(out)?.[1];
    const describedBy = ARIA_DESCRIBEDBY_PATTERN.exec(out)?.[1];
    expect(labelledBy).toBeDefined();
    expect(out).toContain(`<h2 id="${labelledBy}">`);
    expect(out).toContain(`<p id="${describedBy}">`);
  });

  it('points at a description only when it has one', () => {
    const bare = html(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Filters</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    expect(bare).not.toContain('aria-describedby');
    expect(bare).toContain('aria-labelledby=');
  });

  it('does not point at a description while closed, when none is on the page', () => {
    expect(sample(false)).not.toContain('aria-describedby');
  });

  it('has a corner close button with the name it was given', () => {
    expect(sample(true)).toContain('aria-label="Close filters"');
  });

  it('can leave the corner close button out', () => {
    expect(sample(true, { showClose: false })).not.toContain(
      'aria-label="Close filters"',
    );
  });

  it('lends its behaviour to a button of the caller’s own', () => {
    const out = html(
      <Dialog>
        <DialogTrigger asChild>
          <a href="#x">Mine</a>
        </DialogTrigger>
      </Dialog>,
    );
    expect(out).toBe('<a href="#x">Mine</a>');
  });

  it('refuses to be used piecemeal', () => {
    expect(() => html(<DialogTitle>Orphan</DialogTitle>)).toThrow(
      'Dialog parts must be used inside <Dialog>.',
    );
  });
});

describe('hasDescription', () => {
  it('finds a description among the children', () => {
    expect(
      hasDescription(
        <>
          <DialogTitle>T</DialogTitle>
          <DialogDescription>D</DialogDescription>
        </>,
      ),
    ).toBe(true);
  });

  it('finds one nested inside other elements', () => {
    expect(
      hasDescription(
        <div>
          <section>
            <DialogDescription>D</DialogDescription>
          </section>
        </div>,
      ),
    ).toBe(true);
  });

  it('says no for text, nothing, and other elements', () => {
    expect(hasDescription('text')).toBe(false);
    expect(hasDescription(null)).toBe(false);
    expect(hasDescription(<p>plain</p>)).toBe(false);
  });
});

/** A stand-in for the dialog element: records what it was asked to do. */
function fakeDialog(open: boolean) {
  return {
    open,
    showModal: recorder(() => undefined),
    close: recorder(() => undefined),
  };
}

describe('syncModal', () => {
  it('shows a closed dialog modally when it should be open', () => {
    const dialog = fakeDialog(false);
    syncModal(dialog, true);
    expect(dialog.showModal.calls).toEqual([[]]);
    expect(dialog.close.calls).toEqual([]);
  });

  it('closes an open dialog when it should be closed', () => {
    const dialog = fakeDialog(true);
    syncModal(dialog, false);
    expect(dialog.close.calls).toEqual([[]]);
    expect(dialog.showModal.calls).toEqual([]);
  });

  it('does nothing when it already is what it should be (showModal would throw)', () => {
    const shown = fakeDialog(true);
    syncModal(shown, true);
    const hidden = fakeDialog(false);
    syncModal(hidden, false);
    expect(shown.showModal.calls).toEqual([]);
    expect(hidden.close.calls).toEqual([]);
    expect([shown.open, hidden.open]).toEqual([true, false]);
  });
});

describe('backdropClickHandler', () => {
  const dialog = new EventTarget();

  it('closes the dialog for a click on the dialog itself, which is its backdrop', () => {
    const close = recorder(() => undefined);
    backdropClickHandler(dialog, close)({ target: dialog });
    expect(close.calls).toEqual([[]]);
  });

  it('ignores a click on something inside the dialog', () => {
    const close = recorder(() => undefined);
    backdropClickHandler(dialog, close)({ target: new EventTarget() });
    expect(close.calls).toEqual([]);
  });
});

describe('cancelHandler', () => {
  it('takes Escape over from the browser and closes through the dialog’s own state', () => {
    const close = recorder(() => undefined);
    const preventDefault = recorder(() => undefined);
    cancelHandler(true, close)({ preventDefault });
    expect(preventDefault.calls).toEqual([[]]);
    expect(close.calls).toEqual([[]]);
  });

  it('refuses to close a dialog that is busy, but still stops the browser doing it', () => {
    const close = recorder(() => undefined);
    const preventDefault = recorder(() => undefined);
    cancelHandler(false, close)({ preventDefault });
    expect(preventDefault.calls).toEqual([[]]);
    expect(close.calls).toEqual([]);
  });
});

describe('closedBy', () => {
  it('lets the browser close a dismissable dialog on a click outside it', () => {
    expect(closedBy(true)).toEqual({ closedby: 'any' });
  });

  it('keeps a busy dialog open until the page closes it', () => {
    expect(closedBy(false)).toEqual({ closedby: 'none' });
  });
});

describe('supportsLightDismiss', () => {
  it('is true for a dialog whose browser knows closedBy', () => {
    const prototype = { closedBy: 'closerequest' };

    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- JSON.parse returns any, and the test reads the parsed text as the shape its fixture wrote
    expect(supportsLightDismiss(Object.create(prototype) as object)).toBe(true);
  });

  it('is false for a dialog whose browser does not, so it must watch for the click itself', () => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- JSON.parse returns any, and the test reads the parsed text as the shape its fixture wrote
    expect(supportsLightDismiss(Object.create({ open: false }) as object)).toBe(
      false,
    );
  });
});

describe('LEAVE_MS', () => {
  it('outlasts the 200ms fade-out in globals.css, so the content is there to fade', () => {
    expect(LEAVE_MS).toBeGreaterThan(200);
  });
});

describe('DialogContent markup', () => {
  it('says what kind of dialog it is, for the stylesheet’s entry and exit animation', () => {
    const out = html(
      <Dialog open>
        <DialogContent variant="drawer">
          <DialogTitle>T</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    expect(out).toContain('data-variant="drawer"');
    expect(sample(true)).toContain('data-variant="full"');
  });

  it('asks the browser for light dismiss, and for none while busy', () => {
    const dialog = (dismissable: boolean) =>
      html(
        <Dialog open>
          <DialogContent dismissable={dismissable}>
            <DialogTitle>T</DialogTitle>
          </DialogContent>
        </Dialog>,
      );
    expect(dialog(true)).toContain('closedby="any"');
    expect(dialog(false)).toContain('closedby="none"');
  });
});
