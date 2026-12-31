import { Bell } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { NotificationPreferencesContainer } from '@/features/notifications/containers/notification-preferences-container';
import { NotificationsSettingsContainer } from '@/features/notifications/containers/notifications-settings-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('notifications.title');

export default function NotificationsSettingsPage() {
  const t = useTranslations('notifications');

  return (
    <PageMain>
      <PageHeader variant="banner" icon={<Bell />} title={t('title')} description={t('subtitle')} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <NotificationsSettingsContainer />
        <NotificationPreferencesContainer />
      </div>
    </PageMain>
  );
}
