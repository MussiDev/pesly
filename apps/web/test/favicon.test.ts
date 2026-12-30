import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Metadata } from 'next';
import { createTranslator } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';
import es from '../messages/es.json';

vi.mock('next-intl/server', () => ({
  getTranslations: ({ locale, namespace }: { locale: 'es' | 'en'; namespace: 'metadata' }) =>
    Promise.resolve(createTranslator({ locale, messages: locale === 'en' ? en : es, namespace })),
}));
vi.mock('next/font/google', () => ({
  Bricolage_Grotesque: () => ({ variable: '' }),
  Plus_Jakarta_Sans: () => ({ variable: '' }),
}));

const { generateMetadata } = await import('../src/app/[locale]/layout');

const PUBLIC = join(__dirname, '..', 'public');
const metadataOf = (locale: 'es' | 'en'): Promise<Metadata> =>
  generateMetadata({ params: Promise.resolve({ locale }) } as Parameters<
    typeof generateMetadata
  >[0]);

describe('favicon', () => {
  it('is an icon file with 16, 32 and 48 px images', () => {
    const ico = readFileSync(join(PUBLIC, 'favicon.ico'));

    expect([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([0, 1, 3]);
    expect([0, 1, 2].map((index) => ico.readUInt8(6 + index * 16))).toEqual([16, 32, 48]);
  });

  it('is linked from every page, as an icon and as a vector', async () => {
    expect((await metadataOf('es')).icons).toEqual({
      icon: [
        { url: '/favicon.ico', sizes: '16x16 32x32 48x48' },
        { url: '/icons/favicon.svg', type: 'image/svg+xml' },
      ],
      apple: '/icons/apple-touch-icon.png',
    });
    expect(readFileSync(join(PUBLIC, 'icons', 'favicon.svg'), 'utf8')).toContain('<svg');
  });

  it('is not sent to a language by the proxy', () => {
    const source = readFileSync(join(__dirname, '..', 'src', 'proxy.ts'), 'utf8');
    const matcher = /matcher: '(.+)'/.exec(source)?.[1]?.replaceAll('\\\\', '\\') ?? '';
    const proxied = new RegExp(`^${matcher}$`);

    expect(proxied.test('/sign-in')).toBe(true);
    expect(proxied.test('/favicon.ico')).toBe(false);
    expect(proxied.test('/icons/favicon.svg')).toBe(false);
  });
});

describe('default link preview', () => {
  it.each(['es', 'en'] as const)('shows the %s image and no address', async (locale) => {
    const image = `https://pesly.com.ar/og/pesly-${locale}.png`;
    const metadata = await metadataOf(locale);

    expect(metadata.openGraph).toEqual({
      type: 'website',
      siteName: 'Pesly',
      locale: locale === 'en' ? 'en_US' : 'es_AR',
      images: [{ url: image, width: 1200, height: 630 }],
    });
    expect(metadata.twitter).toEqual({ card: 'summary_large_image', images: [image] });
  });
});
