import { PersonalSharesContainer } from '@/features/groups/shares/personal-shares-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('groups.shares.title');

export default function PersonalSharesPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-4 md:p-8">
      <PersonalSharesContainer />
    </main>
  );
}
