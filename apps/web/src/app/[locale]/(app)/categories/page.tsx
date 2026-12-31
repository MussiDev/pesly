import { useTranslations } from 'next-intl';
import { CategoryOverview } from '@/features/category-spending/category-analytics';
import { PageHeader } from '@/components/ui/page-header';
import { CategoriesContainer } from '@/features/categories/containers/categories-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('categories.title');

export default function CategoriesPage() {
  const t = useTranslations('categories');

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-section p-page md:p-8">
      <PageHeader title={t('title')} />
      <CategoryOverview />
      <CategoriesContainer />
    </main>
  );
}
