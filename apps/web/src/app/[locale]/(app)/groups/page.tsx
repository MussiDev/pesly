import { Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import { CreateLink } from '@/components/ui/create-link';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { GroupsListContainer } from '@/features/groups/containers/groups-list-container';
import { Link } from '@/i18n/navigation';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('groups.list.title');

export default function GroupsPage() {
  const t = useTranslations('groups.list');

  return (
    <PageMain>
      <PageHeader
        title={t('title')}
        description={t('description')}
        variant="banner"
        icon={<Users />}
        actions={
          <>
            <Link
              href="/groups/shares"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              {t('sharesLink')}
            </Link>
            <CreateLink href="/groups/new">{t('create')}</CreateLink>
          </>
        }
      />
      <GroupsListContainer />
    </PageMain>
  );
}
