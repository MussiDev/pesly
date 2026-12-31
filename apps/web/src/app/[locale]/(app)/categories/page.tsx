import { Tags } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { CategoryOverview } from '@/features/category-spending/category-analytics';
import { PageHeader } from '@/components/ui/page-header';
import { PageMain } from '@/components/ui/page-main';
import { CategoriesContainer } from '@/features/categories/containers/categories-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('categories.title');

export default function CategoriesPage() {
  const t = useTranslations('categories');

  return (
    <PageMain>
      <PageHeader variant="banner" icon={<Tags />} title={t('title')} />
      <CategoryOverview />
      <CategoriesContainer />
    </PageMain>
  );
}
