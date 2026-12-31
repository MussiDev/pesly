'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { SETTINGS_ITEM, SETTINGS_ITEMS } from '@/features/shell/nav-items';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

/** The settings pages, one tab each; on a phone the row scrolls sideways under the thumb. */
export function SettingsTabs() {
  const t = useTranslations('app.nav');
  const current = usePathname();
  const activeTab = useRef<HTMLAnchorElement>(null);

  // On a phone the last tabs start out of sight: the current one is always brought in.
  useEffect(() => {
    activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [current]);

  return (
    <nav
      aria-label={t('settings')}
      className="mx-auto w-full max-w-7xl overflow-x-auto px-4 pt-2 [scrollbar-width:none] md:px-6"
    >
      <ul className="flex min-w-max gap-1">
        {SETTINGS_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = item.href === current;
          return (
            <li key={item.href}>
              <Link
                ref={active ? activeTab : undefined}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center gap-2 rounded-xl px-3 text-small transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
                  active ? 'bg-accent text-accent-foreground' : 'hover:bg-card',
                )}
              >
                <Icon aria-hidden className="size-4.5" />
                {t(item.href === SETTINGS_ITEM.href ? 'settingsGeneral' : item.labelKey)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
