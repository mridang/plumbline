import { describe, expect, it } from '@jest/globals';

import { Field } from '@/lib/ui/base/field';
import { html } from '../../../helpers/render';

describe('Field', () => {
  it('points its label at the control by id', () => {
    const out = html(
      <Field id="email" label="Email">
        <input id="email" aria-label="Email" />
      </Field>,
    );
    expect(out).toContain('for="email"');
    expect(out).toContain('id="email"');
  });

  it('shows the hint beneath the control when there is one', () => {
    const out = html(
      <Field id="name" label="Name" hint="As it appears on your profile">
        <input id="name" aria-label="Name" />
      </Field>,
    );
    expect(out).toContain('As it appears on your profile');
  });

  it('shows no hint paragraph when there is no hint', () => {
    expect(
      html(
        <Field id="name" label="Name">
          <input id="name" aria-label="Name" />
        </Field>,
      ),
    ).not.toContain('<p');
  });
});
