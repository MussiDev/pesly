import { PageMain } from '@/components/ui/page-main';
import { Suspense } from 'react';
import { CategorySpendingContainer } from '@/features/category-spending/category-spending-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('categorySpending.title');

/** One category's spending in a month (`?id=&month=`), opened from the dashboard ring. */
export default function CategorySpendingPage() {
  return (
    <PageMain>
      {/* useSearchParams needs a Suspense boundary to keep the page prerenderable. */}
      <Suspense>
        <CategorySpendingContainer />
      </Suspense>
    </PageMain>
  );
}
