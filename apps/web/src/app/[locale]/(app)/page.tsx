import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { DashboardContainer } from '@/features/dashboard/containers/dashboard-container';
import { LandingPage } from '@/features/landing/components/landing-page';
import { HomeEntry } from '@/features/landing/containers/entry-gate';
import { landingMetadata } from '@/features/landing/landing-metadata';
import { routing } from '@/i18n/routing';

export async function generateMetadata({ params }: PageProps<'/[locale]'>): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  return landingMetadata(locale);
}

// A Server Component with no data access: the figures are fetched by the client container
// through the Express API.
export default function HomePage() {
  return (
    <HomeEntry landing={<LandingPage />}>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 p-4 md:p-8">
        <DashboardContainer />
      </main>
    </HomeEntry>
  );
}
