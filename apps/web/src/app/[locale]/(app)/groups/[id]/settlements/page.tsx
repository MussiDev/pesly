import { PageMain } from '@/components/ui/page-main';
import { SettlementsHistoryContainer } from '@/features/groups/settlements-history/settlements-history-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('groups.settlements.title');

export default async function GroupSettlementsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PageMain width="reading">
      <SettlementsHistoryContainer groupId={id} />
    </PageMain>
  );
}
