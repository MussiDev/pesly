'use client';

import { useTranslations } from 'next-intl';
import { PageNotice } from '@/components/page-notice';
import { Button, buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

/**
 * What the service worker answers, at any address, when there is no connection and that page was
 * never kept on this device. Trying again is a plain reload: the address is still the one asked for.
 */
export function OfflinePage() {
  const t = useTranslations('app');
  return (
    <PageNotice
      brand={t('brand')}
      title={t('offlinePage.title')}
      description={t('offlinePage.description')}
    >
      <Link href="/movements/new" className={buttonVariants()}>
        {t('offlinePage.record')}
      </Link>
      <Link href="/" className={buttonVariants({ variant: 'outline' })}>
        {t('offlinePage.home')}
      </Link>
      <Button
        variant="ghost"
        onClick={() => {
          window.location.reload();
        }}
      >
        {t('retry')}
      </Button>
    </PageNotice>
  );
}
