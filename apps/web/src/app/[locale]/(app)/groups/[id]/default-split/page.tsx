import { PageMain } from '@/components/ui/page-main';
import { DefaultSplitContainer } from '@/features/groups/default-split/default-split-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('groups.defaultSplit.title');

export default async function GroupDefaultSplitPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PageMain width="reading">
      <DefaultSplitContainer groupId={id} />
    </PageMain>
  );
}
