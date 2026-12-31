import { PageMain } from '@/components/ui/page-main';
import { GroupActivityContainer } from '@/features/groups/activity/group-activity-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('groups.activity.title');

export default async function GroupActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PageMain width="reading">
      <GroupActivityContainer groupId={id} />
    </PageMain>
  );
}
