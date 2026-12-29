import { OfflinePage } from '@/components/offline-page';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('app.offlinePage.title');

export default function OfflineRoute() {
  return <OfflinePage />;
}
