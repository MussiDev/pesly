import { BrandMark } from '@/components/ui/brand-mark';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { InvitationNotice } from '@/features/groups/components/invitation-notice';

/** Public authentication screens: the wordmark on the navy card above one centered form, mobile first. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('app');
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-4 px-4 py-10">
      <p className="flex items-center justify-center gap-3 rounded-card bg-hero py-8 text-display text-hero-foreground">
        <BrandMark className="size-12" />
        {t('brand')}
      </p>
      <InvitationNotice />
      {children}
    </main>
  );
}
