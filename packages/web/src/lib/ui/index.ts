/**
 * @packageDocumentation
 *
 * The generic interface primitives. `base/` holds the building blocks (buttons,
 * cards, callouts, dialogs, popovers, layout and page headers), `app/` the
 * data widgets built on them (tables, tabs, badges, stats, code blocks), and
 * `icons.tsx` the icon set. They know nothing of plumbline's checks, sites or
 * reports: their look comes from the CSS variables the app defines, never from
 * a colour or name written into the primitive, so a sibling app can copy this
 * folder and keep its own look.
 *
 * Import a primitive from this barrel, for example
 * `import { Button, Card } from '@/lib/ui';`. The files inside import each
 * other by relative path, and a primitive imports only `lib/core`, `utils`
 * and this folder.
 */
export { Badge } from './app/badge';
export { CodeBlock } from './app/code-block';
export type { Connection } from './app/connection-indicator';
export { ConnectionIndicator } from './app/connection-indicator';
export { CopyButton } from './app/copy-button';
export { Count } from './app/count';
export { CountsBar } from './app/counts-bar';
export { EmptyState } from './app/empty-state';
export { FilterChip } from './app/filter-chip';
export { KeyValue } from './app/key-value';
export { LinkButton } from './app/link-button';
export { PageHeading } from './app/page-heading';
export { RelativeTime } from './app/relative-time';
export { RowActions } from './app/row-actions';
export { SearchField } from './app/search-field';
export { Section } from './app/section';
export { SegmentedControl } from './app/segmented-control';
export { SegmentedLinks } from './app/segmented-control';
export type { SortDirection } from './app/sort-head-cell';
export { SortHeadCell } from './app/sort-head-cell';
export { CountCell } from './app/stat';
export { Stat } from './app/stat';
export { Dot } from './app/status-dot';
export { Cell } from './app/table';
export { HeadCell } from './app/table';
export { Row } from './app/table';
export { Table } from './app/table';
export { TableBody } from './app/table';
export { TableHead } from './app/table';
export { TabList } from './app/tabs';
export { TabPanel } from './app/tabs';
export type { Tone } from './app/tone';
export { Accordion } from './base/accordion';
export { AccordionContent } from './base/accordion';
export { AccordionItem } from './base/accordion';
export { AccordionTrigger } from './base/accordion';
export { Button } from './base/button';
export { Breadcrumb } from './base/breadcrumb';
export type { Crumb } from './base/breadcrumb';
export { buttonClass } from './base/button';
export { ButtonLink } from './base/button';
export { Callout } from './base/callout';
export { Card } from './base/card';
export { cn } from './base/cn';
export { CopyField } from './base/copy-field';
export { Dialog } from './base/dialog';
export { DialogContent } from './base/dialog';
export { DialogDescription } from './base/dialog';
export { DialogTitle } from './base/dialog';
export { Field } from './base/field';
export { Container } from './base/layout';
export { Eyebrow } from './base/layout';
export { Heading } from './base/layout';
export { NumberBadge } from './base/number-badge';
export { PageHeader } from './base/page-header';
export { Popover } from './base/popover';
export { POPOVER_ITEM } from './base/popover';
export { PopoverLabel } from './base/popover';
export { PopoverSeparator } from './base/popover';
export { Skeleton } from './base/skeleton';
export { SkeletonFrame } from './base/skeleton';
export { TextLink } from './base/text-link';
export { Toggle } from './base/toggle';
export { BoltIcon } from './icons';
export { CheckIcon } from './icons';
export { ChevronIcon } from './icons';
export { CopyIcon } from './icons';
export { GithubIcon } from './icons';
export { GoogleIcon } from './icons';
export { LinkIcon } from './icons';
export { LogoutIcon } from './icons';
export { McpIcon } from './icons';
export { MenuIcon } from './icons';
export { PlugIcon } from './icons';
export { SearchIcon } from './icons';
export { ShieldIcon } from './icons';
