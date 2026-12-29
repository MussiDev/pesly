import { GroupActivityContainer } from '@/features/groups/activity/group-activity-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('groups.activity.title');

export default async function GroupActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-4 md:p-8">
      <GroupActivityContainer groupId={id} />
    </main>
  );
}
