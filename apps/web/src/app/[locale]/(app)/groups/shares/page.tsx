import { PageMain } from '@/components/ui/page-main';
import { PersonalSharesContainer } from '@/features/groups/shares/personal-shares-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('groups.shares.title');

export default function PersonalSharesPage() {
  return (
    <PageMain>
      <PersonalSharesContainer />
    </PageMain>
  );
}
