import { createTranslator } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';
import es from '../messages/es.json';
import robots from '../src/app/robots';
import sitemap from '../src/app/sitemap';

vi.mock('next-intl/server', () => ({
  getTranslations: ({ locale, namespace }: { locale: 'es' | 'en'; namespace: 'landing.meta' }) =>
    Promise.resolve(createTranslator({ locale, messages: locale === 'en' ? en : es, namespace })),
}));

const { landingMetadata } = await import('../src/features/landing/landing-metadata');

describe('robots and sitemap', () => {
  it('lets crawlers in and names the sitemap', () => {
    expect(robots()).toEqual({
      rules: { userAgent: '*', allow: '/' },
      sitemap: 'https://pesly.com.ar/sitemap.xml',
    });
  });

  it('lists only the public landing, one address per language with its alternates', () => {
    const languages = { es: 'https://pesly.com.ar/es', en: 'https://pesly.com.ar/en' };

    expect(sitemap()).toEqual([
      { url: languages.es, alternates: { languages } },
      { url: languages.en, alternates: { languages } },
    ]);
  });
});

describe('landing metadata', () => {
  it.each([
    ['es', 'es_AR', es],
    ['en', 'en_US', en],
  ] as const)('has canonical, hreflang and Open Graph in %s', async (locale, ogLocale, catalog) => {
    const metadata = await landingMetadata(locale);

    expect(metadata.title).toBe(catalog.landing.meta.title);
    expect(metadata.description).toBe(catalog.landing.meta.description);
    expect(metadata.alternates).toEqual({
      canonical: `https://pesly.com.ar/${locale}`,
      languages: {
        es: 'https://pesly.com.ar/es',
        en: 'https://pesly.com.ar/en',
        'x-default': 'https://pesly.com.ar/es',
      },
    });
    expect(metadata.openGraph).toMatchObject({
      type: 'website',
      url: `https://pesly.com.ar/${locale}`,
      locale: ogLocale,
      images: [{ url: `https://pesly.com.ar/og/pesly-${locale}.png`, width: 1200, height: 630 }],
    });
  });
});
