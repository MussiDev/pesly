import type { Metadata, Viewport } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { Bricolage_Grotesque, Plus_Jakarta_Sans } from 'next/font/google';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { ServiceWorkerRegistrar } from '@/components/service-worker-registrar';
import { ThemeProvider } from '@/components/theme-provider';
import { defaultPreview } from '@/features/landing/landing-metadata';
import { routing } from '@/i18n/routing';
import { ENTRY_SCRIPT } from '@/lib/entry-hint';
import { ApiClientProvider } from '@/lib/api-client-provider';
import { THEME_SCRIPT } from '@/lib/theme';
import { THEME_COLORS } from '@/lib/theme-colors';
import { parseWebEnv } from '@/lib/web-env';
import '../globals.css';

// Downloaded at build time and served from the app's own origin, so `font-src 'self'` holds.
const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-plus-jakarta',
});

// Headings and headline figures: a display face with more character than the body text.
const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-bricolage',
});

// Pages render per request so the CSP nonce from `proxy.ts` can be applied to Next.js' scripts.
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: LayoutProps<'/[locale]'>): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'metadata' });
  return {
    title: t('title'),
    description: t('description'),
    icons: {
      icon: [
        { url: '/favicon.ico', sizes: '16x16 32x32 48x48' },
        { url: '/icons/favicon.svg', type: 'image/svg+xml' },
      ],
      apple: '/icons/apple-touch-icon.png',
    },
    ...defaultPreview(locale),
    appleWebApp: { capable: true, title: t('title'), statusBarStyle: 'default' },
  };
}

/**
 * `viewport-fit=cover` lets `env(safe-area-inset-*)` report the notch and the home indicator, which
 * the bottom bar's `pb-safe` relies on; the theme colour tints the status bar in both themes.
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME_COLORS.lightBackground },
    { media: '(prefers-color-scheme: dark)', color: THEME_COLORS.darkBackground },
  ],
};

/** `proxy.ts` sets `x-nonce`; the nonce inside the request CSP is the fallback Next.js itself uses. */
function requestNonce(requestHeaders: Headers): string | undefined {
  const direct = requestHeaders.get('x-nonce');
  if (direct) return direct;
  return /'nonce-([^']+)'/.exec(requestHeaders.get('content-security-policy') ?? '')?.[1];
}

export default async function LocaleLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // Only the API's origin reaches the browser; every API call is made client-side from there.
  const apiOrigin = parseWebEnv(process.env).API_ORIGIN ?? '';
  const nonce = requestNonce(await headers());

  return (
    <html
      lang={locale}
      className={`${plusJakarta.variable} ${bricolage.variable}`}
      suppressHydrationWarning
    >
      <head>
        {nonce
          ? // Plain scripts, not next/script: they must run before first paint. The browser hides
            // the nonce attribute from the client render, hence the suppressed hydration warning.
            [THEME_SCRIPT, ENTRY_SCRIPT].map((script) => (
              <script
                key={script}
                nonce={nonce}
                suppressHydrationWarning
                dangerouslySetInnerHTML={{ __html: script }}
              />
            ))
          : null}
      </head>
      <body className="bg-background text-foreground min-h-dvh antialiased">
        <NextIntlClientProvider>
          <ThemeProvider>
            <ApiClientProvider apiOrigin={apiOrigin}>{children}</ApiClientProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
