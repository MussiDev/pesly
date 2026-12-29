import { EditBudgetContainer } from '@/features/budgets/form/edit-budget-container';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('budgets.form.editTitle');

export default async function EditBudgetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-4 md:p-8">
      <EditBudgetContainer budgetId={id} />
    </main>
  );
}
