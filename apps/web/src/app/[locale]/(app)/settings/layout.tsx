'use client';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { SETTINGS_ITEMS } from '@/features/shell/nav-items';
import { ThemeToggle } from '@/components/theme-toggle';
export default function SettingsLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('app.nav');
  const current = usePathname();
  return (
    <>
      <nav
        className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-2 px-4 py-3 desk:px-6"
        aria-label={t('settings')}
      >
        {SETTINGS_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-small hover:bg-card aria-current:bg-accent aria-current:text-accent-foreground"
              href={item.href}
              key={item.href}
              aria-current={item.href === current ? 'page' : undefined}
            >
              <Icon aria-hidden className="size-4" />
              {t(item.labelKey === 'settings' ? 'profile' : item.labelKey)}
            </Link>
          );
        })}
        <div className="ml-auto">
          <ThemeToggle iconOnly />
        </div>
      </nav>
      {children}
    </>
  );
}
