import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { routing, type Locale } from '@/i18n/routing';
import { SITE_ORIGIN } from '@/lib/site';

const OPEN_GRAPH_LOCALES: Record<Locale, string> = { es: 'es_AR', en: 'en_US' };

/** The landing's address in every language, keyed by language. */
export function landingAddresses(): Record<Locale, string> {
  return { es: `${SITE_ORIGIN}/es`, en: `${SITE_ORIGIN}/en` };
}

export async function landingMetadata(locale: Locale): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'landing.meta' });
  const addresses = landingAddresses();
  const title = t('title');
  const description = t('description');
  const image = {
    url: `${SITE_ORIGIN}/og/pesly-${locale}.png`,
    width: 1200,
    height: 630,
    alt: title,
  };
  return {
    title,
    description,
    alternates: {
      canonical: addresses[locale],
      languages: { ...addresses, 'x-default': addresses[routing.defaultLocale] },
    },
    openGraph: {
      type: 'website',
      siteName: 'Pesly',
      url: addresses[locale],
      locale: OPEN_GRAPH_LOCALES[locale],
      title,
      description,
      images: [image],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image.url] },
  };
}
