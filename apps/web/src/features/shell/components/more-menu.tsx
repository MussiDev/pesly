'use client';

import { ArrowRight, LayoutGrid } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/theme-toggle';
import { IconTile } from '@/components/ui/icon-tile';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { Link } from '@/i18n/navigation';
import type { ApiErrorKey } from '@/lib/api-client';
import { MORE_SECTIONS, NOTICES_ITEM, type NavItem } from '../nav-items';
import { SignOutAlert } from './sign-out-alert';
import { SignOutButton } from './sign-out-button';

export interface MoreMenuProps {
  signingOut: boolean;
  signOutError: ApiErrorKey | undefined;
  onSignOut: () => void;
  /** The warning before a sign out that would lose changes not yet synced. */
  signOutConfirmation?: ReactNode;
  /** The unread count shown on the notices entry; there is no header to carry it on small screens. */
  noticesBadge?: ReactNode;
}

/** Every tool that is not one tap away, in short groups, each with what it is for. */
export function MoreMenu({
  signingOut,
  signOutError,
  onSignOut,
  signOutConfirmation,
  noticesBadge,
}: MoreMenuProps) {
  const t = useTranslations('app');
  const tNav = useTranslations('app.nav');

  return (
    <PageMain className="gap-6">
      <PageHeader
        variant="banner"
        icon={<LayoutGrid />}
        title={t('more.title')}
        description={t('more.description')}
      />
      {MORE_SECTIONS.map((section) => (
        <section
          key={section.labelKey}
          aria-labelledby={`more-${section.labelKey}`}
          className="grid gap-2"
        >
          <h2
            id={`more-${section.labelKey}`}
            className="px-1 text-small font-medium text-muted-foreground"
          >
            {tNav(section.labelKey)}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {section.items.map((item) => (
              <li key={item.href}>
                <Tool
                  item={item}
                  badge={item.href === NOTICES_ITEM.href ? noticesBadge : undefined}
                />
              </li>
            ))}
            {section.labelKey === 'accountSection' ? (
              <li className="flex items-center">
                <ThemeToggle />
              </li>
            ) : null}
          </ul>
        </section>
      ))}
      <SignOutAlert error={signOutError} />
      {signOutConfirmation}
      <SignOutButton pending={signingOut} onSignOut={onSignOut} />
    </PageMain>
  );
}

function Tool({ item, badge }: { item: NavItem; badge?: ReactNode }) {
  const t = useTranslations('app');
  const Icon = item.icon;
  const id = `more-item-${item.labelKey}`;
  return (
    <Link
      href={item.href}
      aria-labelledby={badge === undefined ? id : `${id} ${id}-badge`}
      aria-describedby={`${id}-hint`}
      className="flex h-full min-h-20 items-center gap-3 rounded-card bg-card p-4 transition-colors outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
    >
      <IconTile size="md">
        <Icon />
      </IconTile>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span id={id} className="text-body font-medium">
          {t(`nav.${item.labelKey}`)}
        </span>
        <span id={`${id}-hint`} className="text-small text-muted-foreground">
          {t(`more.hints.${item.labelKey}` as 'more.hints.groups')}
        </span>
      </span>
      {badge === undefined ? null : <span id={`${id}-badge`}>{badge}</span>}
      <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}
