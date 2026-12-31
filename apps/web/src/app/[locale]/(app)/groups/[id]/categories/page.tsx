import { PageMain } from '@/components/ui/page-main';
import { GroupCategoriesContainer } from '@/features/groups/containers/group-categories-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('groups.categories.title');

export default async function GroupCategoriesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PageMain>
      <GroupCategoriesContainer groupId={id} />
    </PageMain>
  );
}
