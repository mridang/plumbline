import { notFound } from 'next/navigation';

import { pageMetadata } from '@/app/_metadata';
import { ChecksShell, setTitle, SetView } from '@/domain/views/checks';
import { RULE_SET_DEFS, CheckBrowser } from '@/domain/modules/checks';
import type { SearchParams } from '@/domain/modules/checks';
import type { ReactElement } from 'react';
import type { Metadata } from 'next';

const checkBrowser = new CheckBrowser();

/** The `plumbline:` prefix of a rule set id. */
const PLUMBLINE_PREFIX = /^plumbline:/u;

/** The dynamic part of the address: `seo/advanced` for `plumbline:seo/advanced`. */
interface Props {
  readonly params: Promise<{ readonly set: string[] }>;
  readonly searchParams: Promise<SearchParams>;
}

/** Every rule set has a page. */
export function generateStaticParams(): { set: string[] }[] {
  return RULE_SET_DEFS.map((set) => ({
    set: set.id.replace(PLUMBLINE_PREFIX, '').split('/'),
  }));
}

/** The page of a rule set is named for it. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const routeParams = await params;
  const id = checkBrowser.setOfSegments(routeParams.set);
  if (!id) {
    return {};
  }
  return pageMetadata({
    title: `${setTitle(id)} rules`,
    description: `Every rule in ${id} and how to turn it on in plumbline.yaml.`,
    path: checkBrowser.setPath(id),
    index: true,
  });
}

/** One rule set: what it is, how to use it and every rule in it. */
export default async function SetPage({
  params,
  searchParams,
}: Props): Promise<ReactElement> {
  const routeParams = await params;
  const id = checkBrowser.setOfSegments(routeParams.set);
  if (!id) {
    notFound();
  }
  return (
    <ChecksShell here={{ kind: 'set', id }}>
      <SetView id={id} view={checkBrowser.parseView(await searchParams)} />
    </ChecksShell>
  );
}
