'use client';

import { POPOVER_ITEM } from '@/lib/ui';
import { useInstallPrompt } from './use-install-prompt';
import type { ReactElement } from 'react';

/**
 * "Add to home screen" as a menu entry, shown only when `install` is given.
 *
 * @param props - the props
 * @param props.install - starts the browser's install prompt, when it offers one
 */
export function InstallMenuEntry({
  install,
}: Readonly<{ install?: () => Promise<void> }>): ReactElement | null {
  if (!install) {
    return null;
  }
  return (
    <button
      type="button"
      className={POPOVER_ITEM}
      onClick={() => {
        void install();
      }}
    >
      Add to home screen
    </button>
  );
}

/** "Add to home screen" as a menu entry, shown only when the browser offers to install. */
export function InstallMenuItem(): ReactElement | null {
  const { install } = useInstallPrompt();
  return <InstallMenuEntry install={install} />;
}
