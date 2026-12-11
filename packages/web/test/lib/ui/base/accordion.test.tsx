import { describe, expect, it } from '@jest/globals';

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/lib/ui/base/accordion';
import { cssClassesOf, html } from '../../../helpers/render';

describe('AccordionItem', () => {
  it('is a native details element, so it opens from the keyboard without script', () => {
    const out = html(
      <Accordion>
        <AccordionItem>
          <AccordionTrigger>Question</AccordionTrigger>
          <AccordionContent>Answer</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );
    expect(out).toContain('<details');
    expect(out).toContain('<summary');
  });

  it('draws a rule beneath it, but not under the last item', () => {
    expect(
      cssClassesOf(html(<AccordionItem>x</AccordionItem>), 'details'),
    ).toContain('border-b');
    expect(
      cssClassesOf(html(<AccordionItem>x</AccordionItem>), 'details'),
    ).toContain('last:border-b-0');
  });

  it('starts open when asked', () => {
    expect(html(<AccordionItem open>x</AccordionItem>)).toContain('open');
  });
});

describe('AccordionTrigger', () => {
  it('turns its chevron when the item is open', () => {
    const out = html(<AccordionTrigger>Question</AccordionTrigger>);
    expect(out).toContain('group-open:rotate-180');
  });

  it('takes a focus ring and a touch-sized target', () => {
    const classes = cssClassesOf(
      html(<AccordionTrigger>q</AccordionTrigger>),
      'summary',
    );
    expect(classes).toContain('focus-ring');
    expect(classes).toContain('min-h-11');
  });
});

describe('AccordionContent', () => {
  it('pads what it reveals beneath the heading', () => {
    expect(
      cssClassesOf(html(<AccordionContent>a</AccordionContent>), 'div'),
    ).toContain('pb-4');
  });
});
