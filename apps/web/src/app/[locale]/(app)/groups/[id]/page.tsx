import { PageMain } from '@/components/ui/page-main';
import { GroupDetailContainer } from '@/features/groups/containers/group-detail-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('metadata.detail.group');

export default async function GroupDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PageMain>
      <GroupDetailContainer groupId={id} />
    </PageMain>
  );
}
