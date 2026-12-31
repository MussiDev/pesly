import { PageMain } from '@/components/ui/page-main';
import { BudgetDetailContainer } from '@/features/budgets/detail/budget-detail-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('metadata.detail.budget');

export default async function BudgetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PageMain>
      <BudgetDetailContainer budgetId={id} />
    </PageMain>
  );
}
