import { PageMain } from '@/components/ui/page-main';
import { GoalsContainer } from '@/features/goals/list/goals-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('goals.list.title');

export default function GoalsPage() {
  return (
    <PageMain>
      <GoalsContainer />
    </PageMain>
  );
}
