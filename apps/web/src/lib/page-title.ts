import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';

/**
 * A screen's `generateMetadata`: the message of its heading followed by the app's name, so tabs,
 * history and screen readers tell screens apart (WCAG 2.4.2). Only catalog messages go in: a
 * detail page is titled by what it shows, never by the name of the thing shown.
 */
export function pageTitle(key: string) {
  return async function generateMetadata({
    params,
  }: {
    params: Promise<{ locale: string }>;
  }): Promise<Metadata> {
    const { locale } = await params;
    const t = await getTranslations({
      locale: hasLocale(routing.locales, locale) ? locale : routing.defaultLocale,
    });
    return { title: `${t(key)} · ${t('metadata.title')}` };
  };
}
