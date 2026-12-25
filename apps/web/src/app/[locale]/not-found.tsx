import { useTranslations } from 'next-intl';
import { PageNotice } from '@/components/page-notice';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

export default function NotFound() {
  const t = useTranslations('app');
  return (
    <PageNotice
      brand={t('brand')}
      title={t('notFound.title')}
      description={t('notFound.description')}
    >
      <Link href="/" className={buttonVariants()}>
        {t('notFound.home')}
      </Link>
      <Link href="/movements" className={buttonVariants({ variant: 'outline' })}>
        {t('notFound.movements')}
      </Link>
    </PageNotice>
  );
}
