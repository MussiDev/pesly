import { PageMain } from '@/components/ui/page-main';
import { BudgetsContainer } from '@/features/budgets/list/budgets-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('budgets.list.title');

export default function BudgetsPage() {
  return (
    <PageMain>
      <BudgetsContainer />
    </PageMain>
  );
}
