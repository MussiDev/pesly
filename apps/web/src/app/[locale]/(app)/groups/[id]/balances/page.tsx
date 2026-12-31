import { PageMain } from '@/components/ui/page-main';
import { GroupBalancesContainer } from '@/features/groups/balances/group-balances-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('metadata.detail.groupBalances');

export default async function GroupBalancesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PageMain>
      <GroupBalancesContainer groupId={id} />
    </PageMain>
  );
}
