'use client';

import { useTranslations } from 'next-intl';
import { SETTINGS_ITEM, SETTINGS_ITEMS } from '@/features/shell/nav-items';
import { Link, usePathname } from '@/i18n/navigation';

/** The settings pages, one tab each; on a phone the row scrolls sideways under the thumb. */
export function SettingsTabs() {
  const t = useTranslations('app.nav');
  const current = usePathname();
  return (
    <nav
      aria-label={t('settings')}
      className="mx-auto w-full max-w-7xl overflow-x-auto px-4 pt-2 [scrollbar-width:none] md:px-6"
    >
      <ul className="flex min-w-max gap-1">
        {SETTINGS_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={item.href === current ? 'page' : undefined}
                className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-small transition-colors outline-none hover:bg-card focus-visible:ring-2 focus-visible:ring-ring aria-current:bg-accent aria-current:text-accent-foreground motion-reduce:transition-none"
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
