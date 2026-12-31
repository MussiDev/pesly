import { PageMain } from '@/components/ui/page-main';
import { GoalDetailContainer } from '@/features/goals/detail/goal-detail-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('metadata.detail.goal');

export default async function GoalDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PageMain>
      <GoalDetailContainer goalId={id} />
    </PageMain>
  );
}
