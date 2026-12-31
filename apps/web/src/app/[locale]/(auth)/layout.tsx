import { BrandMark } from '@/components/ui/brand-mark';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { InvitationNotice } from '@/features/groups/components/invitation-notice';

/** Public authentication screens: the wordmark on the navy card above one centered form, mobile first. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('app');
  return (
    <div className="fynix-auth flex min-h-dvh items-center justify-center px-4 py-8">
      <main className="flex w-full max-w-md flex-col gap-5 rounded-card bg-card p-5 shadow-md sm:p-8">
        <p className="flex items-center gap-3 text-heading">
          <BrandMark className="size-9" />
          {t('brand')}
        </p>
        <InvitationNotice />
        {children}
      </main>
    </div>
  );
}
