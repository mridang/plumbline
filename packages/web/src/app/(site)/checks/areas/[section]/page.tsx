import { notFound } from 'next/navigation';

import { pageMetadata } from '@/app/_metadata';
import { AreaView, ChecksShell } from '@/domain/views/checks';
import { SECTIONS, CheckBrowser } from '@/domain/modules/checks';
import type { SearchParams } from '@/domain/modules/checks';
import type { ReactElement } from 'react';
import type { Metadata } from 'next';

const checkBrowser = new CheckBrowser();

/** The dynamic part of the address: the area's id. */
interface Props {
  readonly params: Promise<{ readonly section: string }>;
  readonly searchParams: Promise<SearchParams>;
}

/** Every area has a page. */
export function generateStaticParams(): { section: string }[] {
  return SECTIONS.map((section) => ({ section: section.id }));
}

/** The page of an area is named for it. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { section: id } = await params;
  const section = SECTIONS.find((s) => s.id === id);
  if (!section) {
    return {};
  }
  return pageMetadata({
    title: `${section.title} rules`,
    description: section.intro,
    path: checkBrowser.areaPath(section.id),
    index: true,
  });
}

/** One area: what it is about and its rules by subsection. */
export default async function AreaPage({
  params,
  searchParams,
}: Props): Promise<ReactElement> {
  const routeParams = await params;
  const id = routeParams.section;
  if (!SECTIONS.some((section) => section.id === id)) {
    notFound();
  }
  return (
    <ChecksShell here={{ kind: 'area', id }}>
      <AreaView id={id} view={checkBrowser.parseView(await searchParams)} />
    </ChecksShell>
  );
}
