import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { BrandMark } from '@/components/ui/brand-mark';

const SECTIONS = ['product', 'security', 'help'] as const;

/** The top of every page seen without a session: the brand, and the sections of the landing. */
export function PublicHeader({
  onLanding = false,
  children,
}: {
  /** On the landing the sections are on this very page. */
  onLanding?: boolean;
  /** The account links, at the right end. */
  children?: ReactNode;
}) {
  const t = useTranslations('landing.sections');
  const app = useTranslations('app');
  const locale = useLocale();
  const landing = `/${locale}`;
  const brand = (
    <>
      <BrandMark />
      {app('brand')}
    </>
  );
  const brandClass = 'flex min-h-11 items-center gap-2 text-heading';

  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4 md:px-8">
      {onLanding ? (
        <p className={brandClass}>{brand}</p>
      ) : (
        <a href={landing} className={brandClass}>
          {brand}
        </a>
      )}
      <div className="flex items-center gap-2 md:gap-6">
        <nav aria-label={t('label')} className="hidden md:block">
          <ul className="flex gap-1">
            {SECTIONS.map((section) => (
              <li key={section}>
                <a
                  href={onLanding ? `#${section}` : `${landing}#${section}`}
                  className="inline-flex min-h-11 items-center rounded-lg px-3 text-small transition-colors outline-none hover:bg-card focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t(section)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {children}
      </div>
    </header>
  );
}
